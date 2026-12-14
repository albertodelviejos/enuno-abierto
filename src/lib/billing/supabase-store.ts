// BillingStore sobre Supabase con service role. Cada consulta lleva el account
// verificado; cada error se lanza (y acaba en 500 + reintento de Stripe) en vez de
// ignorarse como antes (§9).
import type { AdminClient } from "@/lib/supabase/admin";
import type { Json, TablesUpdate } from "@/lib/supabase/database.types";
import type { ApplyResult, BillingStore, ClaimResult } from "./process";

// Resultado jsonb de una RPC de facturación: lanza si falla o si no devuelve nada. El
// cast es inevitable: la base devuelve jsonb y la forma la define process.ts.
function jsonResult<T>(
  fn: string,
  { data, error }: { data: Json | null; error: { message: string } | null }
): T {
  if (error) throw new Error(`${fn}: ${error.message}`);
  if (data === null || data === undefined) throw new Error(`${fn}: sin respuesta`);
  return data as T;
}

export function supabaseBillingStore(admin: AdminClient): BillingStore {
  async function updateEvent(
    accountId: string,
    eventId: string,
    patch: TablesUpdate<"stripe_events">
  ) {
    const { error } = await admin
      .from("stripe_events")
      .update(patch)
      .eq("account_id", accountId)
      .eq("event_id", eventId);
    if (error) throw new Error(`stripe_events: ${error.message}`);
  }

  return {
    async claimEvent(accountId, eventId, type) {
      const r = jsonResult<{ state: string; steps?: string[] | null }>(
        "stripe_event_claim",
        await admin.rpc("stripe_event_claim", {
          p_account: accountId,
          p_event_id: eventId,
          p_type: type,
        })
      );
      if (r.state === "claimed") return { state: "claimed", steps: r.steps ?? [] };
      if (r.state === "processed" || r.state === "busy") return { state: r.state } as ClaimResult;
      throw new Error(`stripe_event_claim: estado inesperado ${r.state}`);
    },

    applyCheckoutPaid: async (accountId, e) =>
      jsonResult<ApplyResult>(
        "stripe_apply_checkout_paid",
        await admin.rpc("stripe_apply_checkout_paid", {
          p_account: accountId,
          p_event_id: e.eventId,
          p_payment: e.paymentId,
          p_amount_cents: e.amountCents,
          p_currency: e.currency,
          p_payment_link: e.paymentLink,
          p_subscription: e.subscriptionId,
        })
      ),

    applyInvoicePaid: async (accountId, e) =>
      jsonResult<ApplyResult>(
        "stripe_apply_invoice_paid",
        await admin.rpc("stripe_apply_invoice_paid", {
          p_account: accountId,
          p_event_id: e.eventId,
          p_invoice: e.invoiceId,
          p_subscription: e.subscriptionId,
          p_amount_cents: e.amountCents,
          p_currency: e.currency,
        })
      ),

    applyInvoiceFailed: async (accountId, e) =>
      jsonResult<ApplyResult>(
        "stripe_apply_invoice_failed",
        await admin.rpc("stripe_apply_invoice_failed", {
          p_account: accountId,
          p_event_id: e.eventId,
          p_invoice: e.invoiceId,
          p_subscription: e.subscriptionId,
          p_attempt: e.attempt,
          p_amount_due_cents: e.amountDueCents,
          p_hosted_url: e.hostedInvoiceUrl,
          p_next_retry: e.nextRetryAt,
        })
      ),

    applySubscriptionDelinquent: async (accountId, e) =>
      jsonResult<ApplyResult>(
        "stripe_apply_subscription_delinquent",
        await admin.rpc("stripe_apply_subscription_delinquent", {
          p_account: accountId,
          p_event_id: e.eventId,
          p_subscription: e.subscriptionId,
          p_status: e.status,
        })
      ),

    saveSteps: (accountId, eventId, steps) => updateEvent(accountId, eventId, { steps }),

    finishEvent: (accountId, eventId, outcome) =>
      updateEvent(accountId, eventId, {
        processed_at: new Date().toISOString(),
        outcome,
        last_error: null,
        locked_until: null,
      }),

    // suelta el cerrojo: el reintento de Stripe puede entrar enseguida
    failEvent: (accountId, eventId, message) =>
      updateEvent(accountId, eventId, { last_error: message.slice(0, 2000), locked_until: null }),

    async notifyTeam(accountId, coachId, title, body, link) {
      const { error } = await admin.rpc("stripe_notify_team", {
        p_account: accountId,
        p_coach: coachId,
        p_title: title,
        p_body: body,
        p_link: link,
      });
      if (error) throw new Error(`stripe_notify_team: ${error.message}`);
    },

    async stripeSecretKey(accountId) {
      const { data, error } = await admin
        .from("account_secrets")
        .select("stripe_secret_key")
        .eq("account_id", accountId)
        .maybeSingle();
      if (error) throw new Error(`account_secrets: ${error.message}`);
      return data?.stripe_secret_key || null;
    },

    async clearSubscription(accountId, clientId, subscriptionId) {
      const { error } = await admin
        .from("clients")
        .update({ stripe_subscription_id: null })
        .eq("id", clientId)
        .eq("account_id", accountId)
        .eq("stripe_subscription_id", subscriptionId);
      if (error) throw new Error(`clients: ${error.message}`);
    },

    async clientContact(accountId, clientId) {
      const { data, error } = await admin
        .from("clients")
        .select("email, full_name, program")
        .eq("id", clientId)
        .eq("account_id", accountId)
        .maybeSingle();
      if (error) throw new Error(`clients: ${error.message}`);
      return data;
    },
  };
}
