// Procesamiento de los eventos de Stripe de UN negocio: el que firmó el evento.
//
// Antes vivía en api/stripe/webhook/route.ts y buscaba el pago por id en toda la base,
// así que una firma válida de A podía marcar pagado un pago de B (§4 de la auditoría de
// septiembre). Aquí el account verificado es obligatorio y viaja a cada lectura y
// escritura.
//
// Orden de un evento:
//   1. claimEvent: lo registra en stripe_events y toma el cerrojo. Si ya se procesó, no
//      se repite nada; si otra entrega lo tiene cogido, 409 y Stripe reintenta.
//   2. apply*: todos los efectos de base de datos en una transacción (funciones SQL de
//      20261213175404_stripe_eventos.sql). Si ya se aplicaron, devuelven el resultado
//      guardado: un reintento no vuelve a sumar el importe ni a alargar el periodo.
//   3. Efectos fuera de la base (cancelar en Stripe, email), apuntados en steps para que
//      un reintento haga solo lo que falte.
//   4. finishEvent marca processed_at. Si algo falla antes: last_error, 500 y Stripe
//      reintenta (§9).
//
// No importa nada de Next ni de Supabase: las dependencias entran por BillingDeps para
// poder probarlo sin red (scripts/test-stripe-billing.mjs).
import type {
  BillingEvent,
  CheckoutPaid,
  InvoiceFailed,
  InvoicePaid,
  SubscriptionDelinquent,
} from "./events";
import { emailSubject, escapeHtml } from "../escape-html";
import { firstName } from "../emails";

export type ClaimResult =
  | { state: "claimed"; steps: string[] }
  | { state: "processed" }
  | { state: "busy" };

// Lo que devuelven las funciones stripe_apply_* (y guarda stripe_events.db_result)
export type ApplyResult = {
  outcome: string;
  client_id?: string | null;
  coach_id?: string | null;
  full_name?: string | null;
  subscription_id?: string | null;
  installments?: number | null;
  paid_installments?: number | null;
};

export interface BillingStore {
  claimEvent(accountId: string, eventId: string, type: string): Promise<ClaimResult>;
  applyCheckoutPaid(accountId: string, e: CheckoutPaid): Promise<ApplyResult>;
  applyInvoicePaid(accountId: string, e: InvoicePaid): Promise<ApplyResult>;
  applyInvoiceFailed(accountId: string, e: InvoiceFailed): Promise<ApplyResult>;
  applySubscriptionDelinquent(
    accountId: string,
    e: SubscriptionDelinquent
  ): Promise<ApplyResult>;
  saveSteps(accountId: string, eventId: string, steps: string[]): Promise<void>;
  finishEvent(accountId: string, eventId: string, outcome: string): Promise<void>;
  failEvent(accountId: string, eventId: string, error: string): Promise<void>;
  notifyTeam(
    accountId: string,
    coachId: string | null,
    title: string,
    body: string,
    link: string
  ): Promise<void>;
  stripeSecretKey(accountId: string): Promise<string | null>;
  // borra el id solo si sigue siendo esa suscripción
  clearSubscription(accountId: string, clientId: string, subscriptionId: string): Promise<void>;
  clientContact(
    accountId: string,
    clientId: string
  ): Promise<{ email: string; full_name: string; program: string } | null>;
}

export type BillingDeps = {
  store: BillingStore;
  cancelSubscription(secretKey: string, subscriptionId: string): Promise<void>;
  sendEmail(to: string, subject: string, html: string): Promise<boolean>;
  log?: (message: string) => void;
};

export type BillingResponse = { status: number; body: Record<string, unknown> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function errorMessage(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

// Un evento en curso: sabe qué pasos externos ya se hicieron en entregas anteriores
class EventRun {
  private steps: Set<string>;
  constructor(
    readonly deps: BillingDeps,
    readonly accountId: string,
    readonly eventId: string,
    steps: string[]
  ) {
    this.steps = new Set(steps);
  }
  done(step: string) {
    return this.steps.has(step);
  }
  async mark(step: string) {
    this.steps.add(step);
    await this.deps.store.saveSteps(this.accountId, this.eventId, [...this.steps]);
  }
  notify(coachId: string | null | undefined, title: string, body: string, link: string) {
    return this.deps.store.notifyTeam(this.accountId, coachId ?? null, title, body, link);
  }
}

export async function processStripeEvent(
  deps: BillingDeps,
  accountId: string,
  event: BillingEvent
): Promise<BillingResponse> {
  // sin account verificado no hay frontera de tenant: es un error de programación
  if (!UUID.test(accountId)) throw new Error("processStripeEvent: account no verificado");
  if (event.kind === "ignored") {
    return { status: 200, body: { received: true, ignored: event.reason } };
  }
  const log = deps.log ?? (() => {});
  const where = `stripe ${event.type} ${event.eventId} (account ${accountId})`;

  let claim: ClaimResult;
  try {
    claim = await deps.store.claimEvent(accountId, event.eventId, event.type);
  } catch (e) {
    log(`${where}: no se pudo registrar: ${errorMessage(e)}`);
    return { status: 500, body: { error: "retry" } };
  }
  if (claim.state === "processed") {
    return { status: 200, body: { received: true, duplicate: true } };
  }
  if (claim.state === "busy") {
    // otra entrega del mismo evento está en curso: Stripe lo reintentará más tarde
    return { status: 409, body: { error: "in_progress" } };
  }

  const run = new EventRun(deps, accountId, event.eventId, claim.steps);
  try {
    const outcome = await handle(run, event);
    await deps.store.finishEvent(accountId, event.eventId, outcome);
    return { status: 200, body: { received: true, outcome } };
  } catch (e) {
    const message = errorMessage(e);
    log(`${where}: ${message}`);
    await deps.store.failEvent(accountId, event.eventId, message).catch(() => {});
    return { status: 500, body: { error: "retry" } };
  }
}

async function handle(
  run: EventRun,
  event: Exclude<BillingEvent, { kind: "ignored" }>
): Promise<string> {
  const store = run.deps.store;
  switch (event.kind) {
    case "checkout_paid": {
      const result = await store.applyCheckoutPaid(run.accountId, event);
      await settleIfComplete(run, result);
      return result.outcome;
    }
    case "invoice_paid": {
      const result = await store.applyInvoicePaid(run.accountId, event);
      await settleIfComplete(run, result);
      return result.outcome;
    }
    case "invoice_failed": {
      const result = await store.applyInvoiceFailed(run.accountId, event);
      if (result.outcome === "failure_recorded" && result.client_id) {
        await emailFailedPayment(run, result.client_id, event.hostedInvoiceUrl);
      }
      return result.outcome;
    }
    case "subscription_delinquent": {
      const result = await store.applySubscriptionDelinquent(run.accountId, event);
      return result.outcome;
    }
  }
}

// Si el programa ya está cobrado al completo, cancela la suscripción en Stripe.
// §8: el id local se conserva hasta que Stripe confirma la cancelación. Si falla, se
// avisa de que sigue activa y se lanza error para que Stripe reentregue el evento y se
// vuelva a intentar (el botón de cancelar de la ficha también sigue disponible).
async function settleIfComplete(run: EventRun, r: ApplyResult) {
  const { client_id: clientId, subscription_id: subscriptionId, installments } = r;
  const paid = r.paid_installments ?? 0;
  if (!clientId || !subscriptionId || !installments || paid < installments) return;
  if (run.done("settle")) return;

  const name = r.full_name || "Cliente";
  const link = `/clientes/${clientId}`;
  const key = await run.deps.store.stripeSecretKey(run.accountId);
  if (!key) {
    // sin clave no hay forma de cancelar: reintentar no lo arregla
    await run.notify(
      r.coach_id,
      "Programa cobrado al completo ⚠️",
      `${name} — ${paid} plazos cobrados, pero el negocio no tiene clave de Stripe: cancela la suscripción a mano para no cobrar de más`,
      link
    );
    await run.mark("settle");
    return;
  }

  try {
    await run.deps.cancelSubscription(key, subscriptionId);
  } catch (e) {
    if (!run.done("settle_aviso")) {
      await run.notify(
        r.coach_id,
        "Cancelación pendiente ⚠️",
        `${name} — ${paid} plazos cobrados, pero Stripe no ha confirmado la cancelación: la suscripción sigue activa. Se reintentará sola; si no, cancélala a mano`,
        link
      );
      await run.mark("settle_aviso");
    }
    throw new Error(`cancelar ${subscriptionId}: ${errorMessage(e)}`);
  }

  await run.deps.store.clearSubscription(run.accountId, clientId, subscriptionId);
  await run.notify(
    r.coach_id,
    "Programa cobrado al completo ✅",
    `${name} — ${paid} plazos cobrados; suscripción cancelada`,
    link
  );
  await run.mark("settle");
}

// RET-02 (dunning): avisa al cliente con el enlace de Stripe para reintentar el pago o
// cambiar la tarjeta. Un fallo de red se reintenta; un "no" de Resend (sin clave, email
// rechazado) no, porque repetirlo no lo cambia.
async function emailFailedPayment(run: EventRun, clientId: string, hostedUrl: string) {
  if (run.done("email")) return;
  const client = await run.deps.store.clientContact(run.accountId, clientId);
  if (client?.email) {
    const first = firstName(client.full_name);
    const sent = await run.deps.sendEmail(
      client.email,
      emailSubject(`${first}, no hemos podido procesar tu pago`),
      `<p>Hola ${escapeHtml(first)},</p>
       <p>El cobro automático de tu plan <b>${escapeHtml(client.program)}</b> ha fallado. Lo volveremos a intentar en los próximos días.</p>
       ${
         /^https:\/\//.test(hostedUrl)
           ? `<p><a href="${escapeHtml(hostedUrl)}">Reintentar el pago o actualizar la tarjeta</a></p>`
           : ""
       }
       <p>Si crees que es un error, responde a este email y lo revisamos.</p>`
    );
    if (!sent) run.deps.log?.(`stripe ${run.eventId}: email de impago no enviado`);
  }
  await run.mark("email");
}
