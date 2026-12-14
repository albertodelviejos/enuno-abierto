// Eventos de Stripe que entiende el webhook, con solo los campos que se leen.
//
// El payload viene firmado, pero eso no lo hace bien formado: se valida en tiempo de
// ejecución y se normaliza a BillingEvent, que es lo único que ve el procesador. Lo que
// no interesa sale como "ignored" y no toca la base de datos.

type StripeRef = string | { id: string } | null;

// checkout.session (lo que crea un Payment Link al pagarse)
type StripeCheckoutSession = {
  id: string;
  payment_status?: string | null; // paid | unpaid | no_payment_required
  amount_total?: number | null; // céntimos
  currency?: string | null;
  // Adaptive Pricing: amount_total/currency van en la moneda del cliente y el importe
  // original (el del Payment Link, en EUR) queda aquí
  currency_conversion?: { amount_total?: number | null; source_currency?: string | null } | null;
  payment_link?: StripeRef;
  subscription?: StripeRef;
  metadata?: Record<string, unknown> | null;
};

type StripeInvoice = {
  id: string;
  billing_reason?: string | null;
  // hasta la API 2025-03-31 la suscripción va en invoice.subscription; desde entonces,
  // en parent.subscription_details. Cada endpoint de webhook fija su versión de API.
  subscription?: StripeRef;
  parent?: { subscription_details?: { subscription?: StripeRef } | null } | null;
  amount_paid?: number | null;
  amount_due?: number | null;
  currency?: string | null;
  attempt_count?: number | null;
  hosted_invoice_url?: string | null;
  next_payment_attempt?: number | null; // unix
};

type StripeSubscription = { id: string; status?: string | null };

type Base = { eventId: string; type: string };

export type CheckoutPaid = Base & {
  kind: "checkout_paid";
  paymentId: string;
  amountCents: number | null;
  currency: string | null;
  paymentLink: string | null;
  subscriptionId: string | null;
};

export type InvoicePaid = Base & {
  kind: "invoice_paid";
  invoiceId: string;
  subscriptionId: string;
  amountCents: number | null;
  currency: string | null;
};

export type InvoiceFailed = Base & {
  kind: "invoice_failed";
  invoiceId: string;
  subscriptionId: string;
  attempt: number;
  amountDueCents: number;
  hostedInvoiceUrl: string;
  nextRetryAt: string | null;
};

export type SubscriptionDelinquent = Base & {
  kind: "subscription_delinquent";
  subscriptionId: string;
  status: "past_due" | "unpaid";
};

export type IgnoredEvent = Base & { kind: "ignored"; reason: string };

export type BillingEvent =
  | CheckoutPaid
  | InvoicePaid
  | InvoiceFailed
  | SubscriptionDelinquent
  | IgnoredEvent;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | null {
  return typeof v === "string" && v !== "" ? v : null;
}

function int(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) ? v : null;
}

// Un campo expandible llega como id o como objeto con id
function refId(v: unknown): string | null {
  if (typeof v === "string") return str(v);
  return isObject(v) ? str(v.id) : null;
}

// null = no es un evento de Stripe (sin id o sin tipo): se responde 400
export function parseStripeEvent(payload: string): BillingEvent | null {
  let raw: unknown;
  try {
    raw = JSON.parse(payload);
  } catch {
    return null;
  }
  if (!isObject(raw) || !isObject(raw.data)) return null;
  const eventId = str(raw.id);
  const type = str(raw.type);
  const object = raw.data.object;
  if (!eventId || !type || !isObject(object) || !str(object.id)) return null;
  const base = { eventId, type };
  const ignored = (reason: string): IgnoredEvent => ({ ...base, kind: "ignored", reason });

  switch (type) {
    // async_payment_succeeded: métodos de pago diferidos (p. ej. SEPA), que llegan a
    // completed como "unpaid" y se confirman después
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = object as StripeCheckoutSession;
      const paymentId = isObject(session.metadata) ? str(session.metadata.payment_id) : null;
      if (!paymentId) return ignored("sin_payment_id");
      if (!UUID.test(paymentId)) return ignored("payment_id_invalido");
      // §4: completar el checkout no es cobrar; solo cuenta un pago efectivo
      if (session.payment_status !== "paid") return ignored("no_pagado");
      const conversion = isObject(session.currency_conversion) ? session.currency_conversion : null;
      const converted = !!str(conversion?.source_currency);
      return {
        ...base,
        kind: "checkout_paid",
        paymentId: paymentId.toLowerCase(),
        amountCents: int(converted ? conversion?.amount_total : session.amount_total),
        currency: str(converted ? conversion?.source_currency : session.currency),
        paymentLink: refId(session.payment_link),
        subscriptionId: refId(session.subscription),
      };
    }

    case "invoice.paid":
    case "invoice.payment_failed": {
      const invoice = object as StripeInvoice;
      // el primer cobro de la suscripción ya llega como checkout.session.completed
      if (type === "invoice.paid" && invoice.billing_reason === "subscription_create") {
        return ignored("primer_cobro");
      }
      const subscriptionId =
        refId(invoice.subscription) ??
        refId(invoice.parent?.subscription_details?.subscription);
      if (!subscriptionId) return ignored("sin_suscripcion");
      if (type === "invoice.paid") {
        return {
          ...base,
          kind: "invoice_paid",
          invoiceId: invoice.id,
          subscriptionId,
          amountCents: int(invoice.amount_paid),
          currency: str(invoice.currency),
        };
      }
      const next = int(invoice.next_payment_attempt);
      return {
        ...base,
        kind: "invoice_failed",
        invoiceId: invoice.id,
        subscriptionId,
        attempt: Math.max(1, int(invoice.attempt_count) ?? 1),
        amountDueCents: Math.max(0, int(invoice.amount_due) ?? 0),
        hostedInvoiceUrl: str(invoice.hosted_invoice_url) ?? "",
        nextRetryAt: next ? new Date(next * 1000).toISOString() : null,
      };
    }

    // Stripe agotó (o está agotando) los reintentos de cobro
    case "customer.subscription.updated": {
      const sub = object as StripeSubscription;
      const previous = isObject(raw.data.previous_attributes)
        ? str(raw.data.previous_attributes.status)
        : null;
      if (
        (sub.status === "past_due" || sub.status === "unpaid") &&
        previous &&
        previous !== sub.status
      ) {
        return { ...base, kind: "subscription_delinquent", subscriptionId: sub.id, status: sub.status };
      }
      return ignored("sin_impago");
    }

    default:
      return ignored("tipo_no_usado");
  }
}
