// Sin red, sin base de datos y sin dependencias nuevas: node scripts/test-stripe-billing.mjs
//
// Ejercita el webhook de Stripe de punta a punta (firma → evento → procesado) con un
// almacén en memoria que imita las funciones SQL de 20261213175404_stripe_eventos.sql:
// todo filtra por account, cada apply_* es atómico y guarda su resultado en el evento.
// Lo que de verdad hacen esas funciones lo prueba supabase/tests/06_stripe_eventos_test.sql;
// aquí se prueba que la web les pasa el account verificado, responde 5xx cuando toca y
// que un reintento repara lo que quedó a medias sin repetir efectos.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
// Carga los .ts de src/ transpilados al vuelo, con el alias @/ de tsconfig
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request.startsWith('@/')) request = path.join(root, 'src', request.slice(2));
  return resolve.call(this, request, ...rest);
};
Module._extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  });
  module._compile(outputText, filename);
};
const require = createRequire(import.meta.url);
const { verifyStripeSignature, cancelSubscription } = require(path.join(root, 'src/lib/stripe.ts'));
const { receiveStripeWebhook } = require(path.join(root, 'src/lib/billing/webhook.ts'));
const { processStripeEvent } = require(path.join(root, 'src/lib/billing/process.ts'));

// Fixtures -----------------------------------------------------------------------------
const A = 'a6000000-0000-0000-0000-00000000000a';
const B = 'a6000000-0000-0000-0000-00000000000b';
const SECRET = { [A]: 'whsec_A', [B]: 'whsec_B' };
const PAY_A = 'a6f00000-0000-0000-0000-0000000000a1';
const PAY_B = 'a6f00000-0000-0000-0000-0000000000b1';
const CLI_A = 'a6d00000-0000-0000-0000-0000000000a1';
const CLI_B = 'a6d00000-0000-0000-0000-0000000000b1';
const PLAN_A = 'a6c00000-0000-0000-0000-0000000000a1';

function fixtures() {
  return {
    plans: [{ id: PLAN_A, account_id: A, months: 2, installments: 2 }],
    clients: [
      { id: CLI_A, account_id: A, lead_id: null, full_name: '<b>Ana</b> López', email: 'ca@test', program: 'Programa A', coach_id: null, amount_paid: 0, plan_id: PLAN_A, stripe_subscription_id: 'sub_A', payment_failed_at: null },
      { id: CLI_B, account_id: B, lead_id: null, full_name: 'Cliente B', email: 'cb@test', program: 'Programa B', coach_id: null, amount_paid: 0, plan_id: null, stripe_subscription_id: 'sub_B', payment_failed_at: null },
    ],
    payments: [
      { id: PAY_A, account_id: A, client_id: CLI_A, lead_id: null, kind: 'renovacion', program: 'Programa A', plan_id: PLAN_A, payment_mode: 'fraccionado', amount: 100, status: 'pendiente', stripe_payment_link: 'plink_A', stripe_invoice_id: null },
      { id: PAY_B, account_id: B, client_id: CLI_B, lead_id: null, kind: 'renovacion', program: 'Programa B', plan_id: null, payment_mode: 'completo', amount: 50, status: 'pendiente', stripe_payment_link: 'plink_B', stripe_invoice_id: null },
    ],
    failures: [],
    notifications: [],
    events: new Map(),
    secretKeys: { [A]: 'sk_A', [B]: 'sk_B' },
  };
}

const tick = () => new Promise((r) => setImmediate(r));

// BillingStore en memoria con la semántica de las funciones SQL -------------------------
function memoryStore(db, faults) {
  const key = (acc, id) => `${acc}|${id}`;
  function lockEvent(acc, id) {
    const ev = db.events.get(key(acc, id));
    if (!ev) throw new Error(`Evento de Stripe ${id} sin registrar en el negocio ${acc}`);
    return ev;
  }
  function failIfAsked() {
    // la transacción falla entera: no se ha escrito nada
    if (faults.apply > 0) {
      faults.apply--;
      throw new Error('apply: conexión perdida');
    }
  }
  const notify = (acc, title, link) => db.notifications.push({ account_id: acc, title, link });
  function progress(acc, client, planId) {
    const plan = db.plans.find((p) => p.id === planId && p.account_id === acc);
    const paid = db.payments.filter((p) => p.account_id === acc && p.status === 'pagado' &&
      p.payment_mode === 'fraccionado' && p.plan_id === planId && p.client_id === client.id).length;
    return { installments: plan?.installments ?? null, paid_installments: paid };
  }
  const settleInfo = (acc, c, planId, sub) => ({
    client_id: c.id, coach_id: c.coach_id, full_name: c.full_name, subscription_id: sub,
    ...progress(acc, c, planId),
  });
  // envuelve cada apply_*: bloquea el evento, devuelve lo guardado o aplica y guarda
  const apply = (fn) => async (acc, e) => {
    await tick();
    const ev = lockEvent(acc, e.eventId);
    if (ev.db_result) return structuredClone(ev.db_result);
    failIfAsked();
    ev.db_result = fn(acc, e);
    return structuredClone(ev.db_result);
  };

  return {
    async claimEvent(acc, id, type) {
      await tick();
      // de aquí al return no hay await: es atómico, como el FOR UPDATE
      let ev = db.events.get(key(acc, id));
      if (!ev) {
        ev = { type, attempts: 0, locked_until: 0, processed_at: null, db_result: null, steps: [], last_error: null };
        db.events.set(key(acc, id), ev);
      }
      if (ev.processed_at) return { state: 'processed' };
      if (ev.locked_until > Date.now()) return { state: 'busy' };
      ev.locked_until = Date.now() + 5 * 60_000;
      ev.attempts++;
      return { state: 'claimed', steps: [...ev.steps] };
    },

    applyCheckoutPaid: apply((acc, e) => {
      const pay = db.payments.find((p) => p.id === e.paymentId && p.account_id === acc);
      if (!pay) return { outcome: 'payment_not_found' };
      if (pay.status === 'pagado') return { outcome: 'already_paid' };
      if (e.amountCents !== Math.round(pay.amount * 100) || e.currency !== 'eur' ||
          (pay.stripe_payment_link && e.paymentLink !== pay.stripe_payment_link)) {
        notify(acc, 'Pago de Stripe que no cuadra ⚠️', '/clientes');
        return { outcome: 'mismatch' };
      }
      pay.status = 'pagado';
      const c = db.clients.find((x) => x.id === pay.client_id && x.account_id === acc);
      c.amount_paid += pay.amount;
      c.stripe_subscription_id = e.subscriptionId ?? c.stripe_subscription_id;
      notify(acc, 'Renovación pagada 🎉', `/clientes/${c.id}`);
      return { outcome: 'renewal', ...settleInfo(acc, c, pay.plan_id, e.subscriptionId) };
    }),

    applyInvoicePaid: apply((acc, e) => {
      const c = db.clients.find((x) => x.account_id === acc && x.stripe_subscription_id === e.subscriptionId);
      if (!c) return { outcome: 'client_not_found' };
      if (db.payments.some((p) => p.stripe_invoice_id === e.invoiceId)) return { outcome: 'invoice_already_recorded' };
      const amount = e.amountCents / 100;
      db.payments.push({ id: `pay_${e.invoiceId}`, account_id: acc, client_id: c.id, kind: 'renovacion', plan_id: c.plan_id, payment_mode: 'fraccionado', amount, status: 'pagado', stripe_invoice_id: e.invoiceId });
      c.amount_paid += amount;
      c.payment_failed_at = null;
      notify(acc, 'Plazo cobrado 💳', `/clientes/${c.id}`);
      return { outcome: 'installment_recorded', ...settleInfo(acc, c, c.plan_id, e.subscriptionId) };
    }),

    applyInvoiceFailed: apply((acc, e) => {
      const c = db.clients.find((x) => x.account_id === acc && x.stripe_subscription_id === e.subscriptionId);
      if (!c) return { outcome: 'client_not_found' };
      if (!db.failures.some((f) => f.invoice === e.invoiceId && f.attempt === e.attempt)) {
        db.failures.push({ account_id: acc, client_id: c.id, invoice: e.invoiceId, attempt: e.attempt });
      }
      c.payment_failed_at = 'ahora';
      notify(acc, 'Plazo fallido ⚠️', `/clientes/${c.id}`);
      return { outcome: 'failure_recorded', client_id: c.id };
    }),

    applySubscriptionDelinquent: apply((acc, e) => {
      const c = db.clients.find((x) => x.account_id === acc && x.stripe_subscription_id === e.subscriptionId);
      if (!c) return { outcome: 'client_not_found' };
      c.payment_failed_at = 'ahora';
      notify(acc, 'Suscripción en impago 🚨', `/clientes/${c.id}`);
      return { outcome: 'delinquent_recorded', client_id: c.id };
    }),

    async saveSteps(acc, id, steps) { await tick(); lockEvent(acc, id).steps = [...steps]; },
    async finishEvent(acc, id, outcome) {
      await tick();
      Object.assign(lockEvent(acc, id), { processed_at: Date.now(), outcome, last_error: null, locked_until: 0 });
    },
    async failEvent(acc, id, message) {
      await tick();
      Object.assign(lockEvent(acc, id), { last_error: message, locked_until: 0 });
    },
    async notifyTeam(acc, _coach, title, _body, link) { await tick(); notify(acc, title, link); },
    async stripeSecretKey(acc) { await tick(); return db.secretKeys[acc] ?? null; },
    async clearSubscription(acc, clientId, sub) {
      await tick();
      const c = db.clients.find((x) => x.id === clientId && x.account_id === acc && x.stripe_subscription_id === sub);
      if (c) c.stripe_subscription_id = null;
    },
    async clientContact(acc, clientId) {
      await tick();
      const c = db.clients.find((x) => x.id === clientId && x.account_id === acc);
      return c ? { email: c.email, full_name: c.full_name, program: c.program } : null;
    },
  };
}

function harness() {
  const db = fixtures();
  const faults = { apply: 0, cancel: 0, email: 0 };
  const cancelled = [];
  const emails = [];
  const deps = {
    store: memoryStore(db, faults),
    async cancelSubscription(key, sub) {
      await tick();
      if (faults.cancel > 0) { faults.cancel--; throw new Error('Stripe 503'); }
      cancelled.push({ key, sub });
    },
    async sendEmail(to, subject, html) {
      await tick();
      if (faults.email > 0) { faults.email--; throw new Error('fetch failed'); }
      emails.push({ to, subject, html });
      return true;
    },
  };
  // firma con el secreto de `signer` y entrega a la URL del account `target`
  function deliver(event, { signer = A, target = signer, t = Math.floor(Date.now() / 1000) } = {}) {
    const payload = JSON.stringify(event);
    const v1 = createHmac('sha256', SECRET[signer]).update(`${t}.${payload}`).digest('hex');
    return receiveStripeWebhook(
      { payload, signature: `t=${t},v1=${v1}`, secret: SECRET[target], accountId: target },
      deps
    );
  }
  const titles = (acc, title) => db.notifications.filter((n) => n.account_id === acc && n.title === title).length;
  return { db, faults, cancelled, emails, deliver, titles, deps };
}

let seq = 0;
const checkout = (paymentId, over = {}) => ({
  id: `evt_${++seq}`,
  type: 'checkout.session.completed',
  data: { object: { id: `cs_${seq}`, payment_status: 'paid', amount_total: 10000, currency: 'eur', payment_link: 'plink_A', subscription: null, metadata: { payment_id: paymentId }, ...over } },
});
const invoice = (type, sub, over = {}) => ({
  id: `evt_${++seq}`,
  type,
  data: { object: { id: `in_${seq}`, billing_reason: 'subscription_cycle', subscription: sub, amount_paid: 10000, amount_due: 10000, currency: 'eur', attempt_count: 1, hosted_invoice_url: 'https://invoice.stripe.com/i/x', next_payment_attempt: null, ...over } },
});

// 1. Firma (§15) ---------------------------------------------------------------------------
{
  const payload = '{"id":"evt_x"}';
  const now = 1_800_000_000;
  const sign = (t, secret = 'whsec') => createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex');
  const ok = (header, secret = 'whsec') => verifyStripeSignature(payload, header, secret, { nowSeconds: now });
  assert.equal(ok(`t=${now},v1=${sign(now)}`), true, 'firma reciente');
  assert.equal(ok(`t=${now - 300},v1=${sign(now - 300)}`), true, 'en el límite de 300 s');
  assert.equal(ok(`t=${now - 301},v1=${sign(now - 301)}`), false, 'una firma de hace más de 5 min se rechaza');
  assert.equal(ok(`t=1,v1=${sign(1)}`), false, 't=1 (1970) se rechaza');
  assert.equal(ok(`t=${now + 3600},v1=${sign(now + 3600)}`), false, 'una firma del futuro también');
  assert.equal(ok(`v1=${sign(now)}`), false, 'sin t');
  assert.equal(ok(`t=${now}`), false, 'sin v1');
  assert.equal(ok(`t=${now},t=${now},v1=${sign(now)}`), false, 't repetido');
  assert.equal(ok(`t=abc,v1=${sign(now)}`), false, 't no numérico');
  assert.equal(ok(`t=${now},v1=${sign(now).slice(1)}`), false, 'v1 mal formado');
  assert.equal(ok(`t=${now},v1=${'0'.repeat(64)},v1=${sign(now)}`), true, 'varias v1 (rotación): vale si una cuadra');
  assert.equal(ok(`t=${now},v1=${sign(now, '')}`, ''), false, 'un secreto vacío no verifica nada');
  assert.equal(ok(null), false, 'sin cabecera');
}

// 2. §4: una firma de A no toca nada de B -------------------------------------------------
{
  const h = harness();
  // firmado por B y entregado en la URL de A: no verifica
  let r = await h.deliver(checkout(PAY_A), { signer: B, target: A });
  assert.equal(r.status, 400, 'firma de otro negocio');

  // firmado por A (válido) con el payment_id de B
  r = await h.deliver(checkout(PAY_B, { amount_total: 5000, payment_link: 'plink_B' }));
  assert.equal(r.status, 200);
  assert.equal(r.body.outcome, 'payment_not_found', 'el pago de B no existe para A');
  assert.equal(h.db.payments.find((p) => p.id === PAY_B).status, 'pendiente', 'el pago de B sigue pendiente');

  r = await h.deliver(invoice('invoice.paid', 'sub_B'));
  assert.equal(r.body.outcome, 'client_not_found', 'la suscripción de B no existe para A');
  r = await h.deliver(invoice('invoice.payment_failed', 'sub_B'));
  assert.equal(r.body.outcome, 'client_not_found');
  r = await h.deliver({ id: `evt_${++seq}`, type: 'customer.subscription.updated',
    data: { object: { id: 'sub_B', status: 'past_due' }, previous_attributes: { status: 'active' } } });
  assert.equal(r.body.outcome, 'client_not_found');
  const b = h.db.clients.find((c) => c.id === CLI_B);
  assert.deepEqual([b.amount_paid, b.payment_failed_at, b.stripe_subscription_id], [0, null, 'sub_B'], 'el cliente de B intacto');
  assert.equal(h.db.notifications.filter((n) => n.account_id === B).length, 0, 'nadie de B recibe avisos');
  assert.equal(h.emails.length, 0, 'ni el cliente de B un email');

  // el account sin verificar no llega a procesarse
  await assert.rejects(processStripeEvent(h.deps, 'cualquiera', { kind: 'ignored', eventId: 'e', type: 't', reason: 'x' }));
}

// 3. Solo cuenta un pago efectivo y que cuadre --------------------------------------------
{
  const h = harness();
  let r = await h.deliver(checkout(PAY_A, { payment_status: 'unpaid' }));
  assert.deepEqual([r.status, r.body.ignored], [200, 'no_pagado'], 'checkout sin pagar se ignora');
  assert.equal(h.db.events.size, 0, 'y ni se registra');
  r = await h.deliver(checkout(PAY_A, { amount_total: 100 }));
  assert.equal(r.body.outcome, 'mismatch', 'importe distinto');
  r = await h.deliver(checkout(PAY_A, { currency: 'usd' }));
  assert.equal(r.body.outcome, 'mismatch', 'moneda distinta');
  r = await h.deliver(checkout(PAY_A, { payment_link: 'plink_otro' }));
  assert.equal(r.body.outcome, 'mismatch', 'enlace de pago distinto');
  assert.equal(h.db.payments.find((p) => p.id === PAY_A).status, 'pendiente', 'el pago sigue pendiente');
  assert.equal(h.titles(A, 'Pago de Stripe que no cuadra ⚠️'), 3, 'y el equipo se entera');
  // Adaptive Pricing: el cliente paga en su moneda; cuenta el importe original en EUR
  r = await h.deliver(checkout(PAY_A, { amount_total: 210000, currency: 'mxn',
    currency_conversion: { amount_total: 10000, source_currency: 'eur', fx_rate: '21' } }));
  assert.equal(r.body.outcome, 'renewal', 'un pago en moneda local que convierte al importe esperado vale');
}

// 4. Reenvíos y repeticiones (§15 + idempotencia) ------------------------------------------
{
  const h = harness();
  const event = checkout(PAY_A);
  let r = await h.deliver(event);
  assert.equal(r.body.outcome, 'renewal');
  r = await h.deliver(event); // Stripe reentrega el mismo evento con firma nueva
  assert.deepEqual([r.status, r.body.duplicate], [200, true], 'un evento procesado no se repite');
  const old = Math.floor(Date.now() / 1000) - 3600;
  r = await h.deliver(event, { t: old });
  assert.equal(r.status, 400, 'una petición capturada hace una hora se rechaza');
  assert.equal(h.db.clients.find((c) => c.id === CLI_A).amount_paid, 100, 'el importe se suma una vez');
  assert.equal(h.titles(A, 'Renovación pagada 🎉'), 1, 'y se avisa una vez');
}

// 5. §9: un fallo a medias se repara en el reintento ---------------------------------------
{
  const h = harness();
  const event = checkout(PAY_A);
  h.faults.apply = 1;
  let r = await h.deliver(event);
  assert.equal(r.status, 500, 'fallo de base de datos → 500 para que Stripe reintente');
  const ev = h.db.events.get(`${A}|${event.id}`);
  assert.match(ev.last_error, /conexión perdida/, 'queda apuntado el error');
  assert.equal(ev.processed_at, null);
  r = await h.deliver(event);
  assert.deepEqual([r.status, r.body.outcome], [200, 'renewal'], 'el reintento lo aplica');
  assert.equal(h.db.clients.find((c) => c.id === CLI_A).amount_paid, 100);
}

// 6. §8: la cancelación fallida conserva la suscripción y se reintenta --------------------
{
  const h = harness();
  // primer plazo (checkout) y segundo (invoice) de un programa de 2 plazos
  await h.deliver(checkout(PAY_A, { subscription: 'sub_A' }));
  assert.equal(h.cancelled.length, 0, 'con 1 de 2 plazos no se cancela');
  const event = invoice('invoice.paid', 'sub_A');
  h.faults.cancel = 2;
  let r = await h.deliver(event);
  const cliA = () => h.db.clients.find((c) => c.id === CLI_A);
  assert.equal(r.status, 500, 'Stripe no confirma la cancelación → 500');
  assert.equal(cliA().stripe_subscription_id, 'sub_A', 'el id de la suscripción se conserva');
  assert.equal(h.titles(A, 'Cancelación pendiente ⚠️'), 1, 'se avisa del estado real');
  assert.equal(h.titles(A, 'Programa cobrado al completo ✅'), 0, 'sin anunciar una cancelación que no ha pasado');
  r = await h.deliver(event);
  assert.equal(r.status, 500, 'sigue fallando');
  assert.equal(h.titles(A, 'Cancelación pendiente ⚠️'), 1, 'sin repetir el aviso');
  r = await h.deliver(event);
  assert.deepEqual([r.status, r.body.outcome], [200, 'installment_recorded'], 'a la tercera, cancela');
  assert.deepEqual(h.cancelled, [{ key: 'sk_A', sub: 'sub_A' }], 'con la clave de A');
  assert.equal(cliA().stripe_subscription_id, null, 'y solo entonces borra el id');
  assert.equal(h.titles(A, 'Programa cobrado al completo ✅'), 1);
  assert.equal(cliA().amount_paid, 200, 'los dos plazos, sumados una vez cada uno');
  assert.equal(h.db.payments.filter((p) => p.stripe_invoice_id === event.data.object.id).length, 1);
  assert.equal(h.titles(A, 'Plazo cobrado 💳'), 1);
}

// 7. El email de impago se reintenta sin repetir el aviso al equipo ------------------------
{
  const h = harness();
  const event = invoice('invoice.payment_failed', 'sub_A');
  h.faults.email = 1;
  let r = await h.deliver(event);
  assert.equal(r.status, 500, 'fallo de red al mandar el email → 500');
  r = await h.deliver(event);
  assert.deepEqual([r.status, r.body.outcome], [200, 'failure_recorded']);
  assert.equal(h.emails.length, 1, 'el email sale una vez');
  assert.ok(h.emails[0].html.includes('Hola &#60;b&#62;Ana&#60;/b&#62;,') &&
    !h.emails[0].html.includes('<b>Ana'), 'el nombre va escapado en el HTML');
  assert.equal(h.titles(A, 'Plazo fallido ⚠️'), 1, 'el equipo se entera una vez');
  assert.equal(h.db.failures.length, 1);
}

// 8. Dos entregas simultáneas del mismo evento ---------------------------------------------
{
  const h = harness();
  const event = checkout(PAY_A);
  const results = await Promise.all([h.deliver(event), h.deliver(event)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409], 'una entra, la otra espera turno');
  assert.equal(h.db.clients.find((c) => c.id === CLI_A).amount_paid, 100, 'efectos una sola vez');
  const r = await h.deliver(event);
  assert.equal(r.body.duplicate, true, 'y el reintento de la que esperaba ya lo encuentra hecho');
}

// 9. cancelSubscription: solo ids de suscripción, codificados en la URL ----------------------
{
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, method: init.method, auth: init.headers.Authorization });
    return { ok: true, status: 200, text: async () => '{}' };
  };
  try {
    for (const bad of ['../customers/cus_X', 'sub_A/../../customers/cus_X', 'cus_123', 'sub_', 'sub_A B',
      'sub_A?expand[]=customer', 'sub_A%2F..', 'SUB_A', ' sub_A', 'sub_A\n', '']) {
      await assert.rejects(cancelSubscription('sk_A', bad), /id de suscripción no válido/, `rechazado: ${bad}`);
    }
    assert.equal(calls.length, 0, 'sin llamar a Stripe con un id que no es de suscripción');
    await cancelSubscription('sk_A', 'sub_1PqRsTuVwXyZ');
    assert.deepEqual(calls, [{ url: 'https://api.stripe.com/v1/subscriptions/sub_1PqRsTuVwXyZ', method: 'DELETE', auth: 'Bearer sk_A' }]);
    // ya cancelada en Stripe: se da por buena
    globalThis.fetch = async () => ({ ok: false, status: 404, text: async () => 'No such subscription' });
    await cancelSubscription('sk_A', 'sub_1');
    globalThis.fetch = async () => ({ ok: false, status: 400, text: async () => 'subscription is canceled' });
    await cancelSubscription('sk_A', 'sub_1');
    globalThis.fetch = async () => ({ ok: false, status: 500, text: async () => 'boom' });
    await assert.rejects(cancelSubscription('sk_A', 'sub_1'), /Stripe cancel: boom/);
  } finally {
    globalThis.fetch = realFetch;
  }
}

console.log('OK: firma con caducidad, aislamiento entre negocios, pago efectivo, idempotencia, ' +
  'reintentos que reparan, cancelación conservada, entregas simultáneas y cancelación solo de ' +
  'ids sub_ codificados.');
