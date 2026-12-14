// Rutas públicas sin login (onboarding, /f/, reserva) con Supabase, Google y Cloudflare
// simulados. Sin base de datos, sin red, sin dependencias: node scripts/test-flujos-publicos.mjs
// Lo que se prueba aquí es la ruta; las reglas de la base las prueba supabase/tests/07.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Module, { createRequire } from 'node:module';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const realRequire = createRequire(import.meta.url);

// --- Supabase simulado -----------------------------------------------------------------
// Cada consulta se resuelve con db.respond({ table, op, filters, payload }) y queda
// anotada en db.calls para poder mirar qué se pidió.
const db = { calls: [], rpcs: [], respond: () => ({ data: null, error: null }), rpc: () => ({ data: null, error: null }) };
function query(table) {
  const q = { table, op: 'select', filters: {}, payload: undefined };
  const run = () => {
    db.calls.push(q);
    return Promise.resolve(db.respond(q));
  };
  const b = {
    select() { return b; },
    insert(p) { q.op = 'insert'; q.payload = p; return b; },
    update(p) { q.op = 'update'; q.payload = p; return b; },
    delete() { q.op = 'delete'; return b; },
    eq(k, v) { q.filters[k] = v; return b; },
    is(k, v) { q.filters[k] = v; return b; },
    in(k, v) { q.filters[k] = v; return b; },
    gt(k, v) { q.filters[k] = v; return b; },
    order() { return b; },
    limit() { return b; },
    maybeSingle: run,
    single: run,
    then(res, rej) { return run().then(res, rej); },
  };
  return b;
}
const admin = {
  from: query,
  rpc(name, args) { db.rpcs.push({ name, args }); return Promise.resolve(db.rpc(name, args)); },
};

const google = {
  adminClient: () => admin,
  busyRanges: async () => [],
  createMeetEvent: async () => ({ meetLink: 'https://meet.test/x', eventId: 'e1' }),
};
const nextServer = {
  NextResponse: { json: (body, init) => ({ status: init?.status ?? 200, body }) },
};
const mocks = {
  '@/lib/google': google,
  '@/lib/supabase/admin': { adminClient: () => admin },
  'next/server': nextServer,
  '@/lib/setter': { notifySetter: () => {} },
  '@/lib/crm': { fmtDate: () => 'lunes', fmtTime: () => '10:00' },
};

// --- Carga de los .ts de la app transpilados, con los mocks de arriba ------------------
const cache = new Map();
function load(file) {
  const abs = path.resolve(root, file);
  if (cache.has(abs)) return cache.get(abs).exports;
  const out = ts.transpileModule(fs.readFileSync(abs, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = new Module(abs);
  cache.set(abs, mod);
  mod.require = (spec) => {
    if (spec in mocks) return mocks[spec];
    if (spec.startsWith('@/')) return load(path.join('src', spec.slice(2)) + '.ts');
    if (spec.startsWith('.')) return load(path.join(path.dirname(path.relative(root, abs)), spec) + '.ts');
    return realRequire(spec);
  };
  mod._compile(out, abs);
  return mod.exports;
}

function req(body, headers = {}) {
  const h = { host: 'coach.enuno.app', 'x-forwarded-for': '203.0.113.7, 10.0.0.1', ...headers };
  return { json: async () => body, headers: { get: (k) => h[k.toLowerCase()] ?? null } };
}
function reset() {
  db.calls = [];
  db.rpcs = [];
}

const TOKEN = '11111111-2222-4333-8444-555555555555';
const CLIENT = '99999999-8888-4777-8666-555555555555';
const ACCOUNT = 'aaaaaaaa-0000-4000-8000-000000000001';
const FORM = { id: 'f0000000-0000-4000-8000-000000000001', kind: 'onboarding',
  fields: [{ key: 'objetivo', required: true }, { key: 'dias' }] };

// --- /api/onboarding/submit -------------------------------------------------------------
const onboarding = load('src/app/api/onboarding/submit/route.ts');
function onboardingDb({ link = {}, contract = null, sub = null, form = FORM } = {}) {
  db.respond = (q) => {
    if (q.table === 'onboarding_links') {
      return { data: link === null ? null : { client_id: CLIENT, account_id: ACCOUNT,
        expires_at: new Date(Date.now() + 86400e3).toISOString(), used_at: null, ...link } };
    }
    if (q.table === 'clients') {
      // la ficha se busca dentro del negocio del enlace
      assert.equal(q.filters.account_id, ACCOUNT);
      return { data: { id: CLIENT, full_name: 'Ana Pérez', account_id: ACCOUNT } };
    }
    if (q.table === 'forms') {
      assert.equal(q.filters.account_id, ACCOUNT);
      assert.equal(q.filters.kind, 'onboarding');
      return { data: form };
    }
    if (q.table === 'contracts') return { data: contract };
    if (q.table === 'form_submissions') return { data: sub };
    throw new Error(`tabla inesperada ${q.table}`);
  };
  db.rpc = () => ({ data: 'ok', error: null });
}
const firma = { tax_name: 'Ana Pérez', tax_id: '12345678Z', tax_address: 'Calle 1',
  signature: 'data:image/png;base64,AAA' };

reset(); onboardingDb({ link: null });
// N13: un enlace viejo (el id del cliente) ya no firma
let r = await onboarding.POST(req({ token: CLIENT, answers: { objetivo: 'x' }, ...firma }));
assert.equal(r.status, 404);
assert.equal(db.rpcs.length, 0);

reset(); onboardingDb({ link: { expires_at: new Date(Date.now() - 1000).toISOString() } });
r = await onboarding.POST(req({ token: TOKEN, answers: { objetivo: 'x' }, ...firma }));
assert.equal(r.status, 410);

reset(); onboardingDb({ link: { used_at: new Date().toISOString() } });
r = await onboarding.POST(req({ token: TOKEN, answers: { objetivo: 'x' }, ...firma }));
assert.equal(r.status, 409);

reset(); onboardingDb();
r = await onboarding.POST(req({ token: TOKEN, answers: { dias: '3' }, ...firma }));
assert.equal(r.status, 400, 'falta una respuesta obligatoria');
assert.equal(db.rpcs.length, 0);

reset(); onboardingDb();
r = await onboarding.POST(req({ token: TOKEN, answers: { objetivo: 'x' }, ...firma, signature: 'javascript:1' }));
assert.equal(r.status, 400, 'firma que no es un PNG');

reset(); onboardingDb();
r = await onboarding.POST(req({ token: TOKEN, form_id: 'otro', client_id: 'otro',
  answers: { objetivo: 'Fuerza', inventada: 'no' }, ...firma }));
assert.equal(r.status, 200);
assert.equal(db.rpcs.length, 1);
assert.equal(db.rpcs[0].name, 'complete_onboarding');
// el formulario lo elige el servidor (el del negocio), y solo pasan sus claves
assert.equal(db.rpcs[0].args.p_form, FORM.id);
assert.deepEqual(db.rpcs[0].args.p_answers, { objetivo: 'Fuerza' });
assert.equal(db.rpcs[0].args.p_token, TOKEN);
// ni la ruta escribe nada por su cuenta: todo va en la transacción
assert.equal(db.calls.filter((c) => c.op !== 'select').length, 0);

reset(); onboardingDb(); db.rpc = () => ({ data: null, error: { message: 'boom' } });
r = await onboarding.POST(req({ token: TOKEN, answers: { objetivo: 'x' }, ...firma }));
assert.equal(r.status, 500, 'un fallo de la base ya no responde éxito');

// recuperación: contrato firmado y sin cuestionario; no pide firma
reset(); onboardingDb({ contract: { client_id: CLIENT } });
r = await onboarding.POST(req({ token: TOKEN, answers: { objetivo: 'Recuperado' } }));
assert.equal(r.status, 200);
assert.equal(db.rpcs[0].args.p_signature, '');

reset(); onboardingDb({ contract: { client_id: CLIENT }, sub: { id: 's1' } });
r = await onboarding.POST(req({ token: TOKEN, answers: { objetivo: 'x' } }));
assert.equal(r.status, 409, 'firmado y con cuestionario: nada que hacer');

// --- /api/formularios/submit ------------------------------------------------------------
const formularios = load('src/app/api/formularios/submit/route.ts');
const REQ = '33333333-4444-4555-8666-777777777777';
reset();
db.respond = (q) => {
  if (q.table === 'form_requests') return { data: { id: REQ, form_id: 'form-1', account_id: ACCOUNT, submitted_at: null } };
  if (q.table === 'forms') {
    assert.equal(q.filters.account_id, ACCOUNT, 'el formulario, del negocio de la petición');
    return { data: { fields: [{ key: 'peso', required: true }] } };
  }
  throw new Error(`tabla inesperada ${q.table}`);
};
db.rpc = () => ({ data: 'ok', error: null });
r = await formularios.POST(req({ request_id: REQ, answers: { peso: 80, otra: 'x' } }));
assert.equal(r.status, 200);
assert.deepEqual(db.rpcs[0], { name: 'submit_form_request', args: { p_request: REQ, p_answers: { peso: '80' } } });

reset(); db.rpc = () => ({ data: 'already_submitted', error: null });
r = await formularios.POST(req({ request_id: REQ, answers: { peso: 80 } }));
assert.equal(r.status, 409);

reset(); db.rpc = () => ({ data: null, error: { message: 'null value in column "account_id"' } });
r = await formularios.POST(req({ request_id: REQ, answers: { peso: 80 } }));
assert.equal(r.status, 500);

// --- /api/agenda/book -------------------------------------------------------------------
const book = load('src/app/api/agenda/book/route.ts');
const START = new Date(Date.now() + 3 * 86400e3);
START.setUTCMinutes(0, 0, 0);
const reserva = {
  full_name: 'Lead Prueba', email: 'Ana.B+promo@Gmail.com', phone: '+34 600 000 000',
  instagram: '@lead', form: { objetivo: 'Bajar peso', tiempo: '1 año', probado: 'dietas', extra: 'x' },
  starts_at: START.toISOString(),
};
let limite = 'ok';
function bookDb() {
  db.rpc = (name) => {
    if (name === 'account_by_host') return { data: ACCOUNT, error: null };
    if (name === 'check_booking_rate') return { data: limite, error: null };
    if (name === 'available_slots') return { data: [{ starts_at: START.toISOString(), closer_id: 'closer-1' }], error: null };
    throw new Error(`rpc inesperada ${name}`);
  };
  db.respond = (q) => {
    if (q.table === 'leads' && q.op === 'insert') return { data: { id: 'lead-1' }, error: null };
    if (q.table === 'appointments' && q.op === 'insert') return { data: { id: 'appt-1' }, error: null };
    if (q.table === 'profiles') return { data: [{ id: 'admin-1' }], error: null };
    return { data: null, error: null };
  };
}
const realFetch = globalThis.fetch;
let siteverify = [];
globalThis.fetch = async (url, init) => {
  if (String(url).includes('challenges.cloudflare.com')) {
    siteverify.push(Object.fromEntries(new URLSearchParams(init.body)));
    if (globalThis.__cfDown) throw new Error('sin red');
    return { ok: true, json: async () => ({ success: globalThis.__cfOk === true }) };
  }
  throw new Error(`fetch inesperado a ${url}`);
};

// sin Turnstile configurado: como antes + límite
delete process.env.TURNSTILE_SECRET_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = 'clave-de-prueba';
reset(); bookDb(); limite = 'ok';
r = await book.POST(req(reserva));
assert.equal(r.status, 200);
const rate = db.rpcs.find((x) => x.name === 'check_booking_rate').args;
assert.equal(rate.p_kind, 'book');
assert.equal(rate.p_account, ACCOUNT);
// IP y email viajan como HMAC, nunca en claro
assert.match(rate.p_ip_hash, /^[0-9a-f]{64}$/);
assert.ok(!JSON.stringify(rate).includes('203.0.113.7'));
assert.ok(!JSON.stringify(rate).toLowerCase().includes('gmail'));
const lead = db.calls.find((c) => c.table === 'leads' && c.op === 'insert').payload;
assert.deepEqual(lead.form, { objetivo: 'Bajar peso', tiempo: '1 año', probado: 'dietas' });
assert.equal(lead.account_id, ACCOUNT);
const notif = db.calls.find((c) => c.table === 'notifications');
assert.equal(notif.payload[0].account_id, ACCOUNT);

// el mismo buzón con otro alias de Gmail cuenta igual
const hashA = rate.p_email_hash;
reset(); bookDb();
await book.POST(req({ ...reserva, email: 'anab@gmail.com' }));
assert.equal(db.rpcs.find((x) => x.name === 'check_booking_rate').args.p_email_hash, hashA);

reset(); bookDb(); limite = 'ip';
r = await book.POST(req(reserva));
assert.equal(r.status, 429);
assert.equal(db.calls.filter((c) => c.op === 'insert').length, 0, 'sin cupo no se crea lead');

reset(); bookDb(); limite = 'ok';
db.rpc = ((orig) => (name, args) => name === 'check_booking_rate'
  ? { data: null, error: { message: 'function does not exist' } } : orig(name, args))(db.rpc);
r = await book.POST(req(reserva));
assert.equal(r.status, 503, 'sin poder contar, falla cerrado');

for (const [campo, valor] of [
  ['full_name', 'x'.repeat(121)],
  ['email', 'no-es-un-email'],
  ['email', ''],
  ['phone', '<script>'],
  ['instagram', 'y'.repeat(101)],
  ['form', { objetivo: 'z'.repeat(1001) }],
  ['form', { tiempo: 'z'.repeat(201) }],
  ['starts_at', 'mañana'],
  ['full_name', { $ne: 1 }],
]) {
  reset(); bookDb();
  r = await book.POST(req({ ...reserva, [campo]: valor }));
  assert.equal(r.status, 400, `${campo} inválido`);
  assert.equal(db.rpcs.length, 0);
}

// saltos de línea fuera del nombre (va en el asunto de la invitación)
reset(); bookDb();
await book.POST(req({ ...reserva, full_name: 'Lead\nPrueba\u0007' }));
assert.equal(db.calls.find((c) => c.table === 'leads').payload.full_name, 'Lead Prueba');

// un ref raro no bloquea la reserva
reset(); bookDb();
r = await book.POST(req({ ...reserva, ref: 'ABC123.' }));
assert.equal(r.status, 200);

// con Turnstile: sin token, token malo o Cloudflare caído -> 403, y sin gastar cupo
process.env.TURNSTILE_SECRET_KEY = 'secreto';
for (const [token, ok, down] of [[undefined, false, false], ['tok', false, false], ['tok', true, true]]) {
  reset(); bookDb(); siteverify = [];
  globalThis.__cfOk = ok; globalThis.__cfDown = down;
  r = await book.POST(req({ ...reserva, turnstile_token: token }));
  assert.equal(r.status, 403);
  assert.ok(!db.rpcs.some((x) => x.name === 'check_booking_rate'), 'el captcha va antes que el cupo');
}
reset(); bookDb(); siteverify = []; globalThis.__cfOk = true; globalThis.__cfDown = false;
r = await book.POST(req({ ...reserva, turnstile_token: 'tok' }));
assert.equal(r.status, 200);
assert.deepEqual(siteverify[0], { secret: 'secreto', response: 'tok', remoteip: '203.0.113.7' });
delete process.env.TURNSTILE_SECRET_KEY;

// --- /api/agenda/slots ------------------------------------------------------------------
const slots = load('src/app/api/agenda/slots/route.ts');
reset(); bookDb(); limite = 'ok';
r = await slots.GET(req(null, { host: 'otra.enuno.app' }));
assert.equal(r.status, 200);
assert.equal(r.body.length, 1);
const n = db.rpcs.length;
r = await slots.GET(req(null, { host: 'otra.enuno.app' }));
assert.equal(r.body.length, 1);
assert.equal(db.rpcs.length, n, 'la segunda consulta sale de la caché: ni base ni Google');

reset(); bookDb(); limite = 'ip';
r = await slots.GET(req(null, { host: 'tercera.enuno.app' }));
assert.equal(r.status, 429);

globalThis.fetch = realFetch;
console.log('OK: onboarding con token, /f/ con account, reserva con límite, validación y Turnstile.');
