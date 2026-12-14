// Entrada del webhook: firma → evento → procesado en el negocio dueño del secreto.
// Sin Next ni Supabase, para poder probarlo entero sin red.
import { verifyStripeSignature } from "@/lib/stripe";
import { parseStripeEvent } from "./events";
import { processStripeEvent, type BillingDeps, type BillingResponse } from "./process";

export async function receiveStripeWebhook(
  input: {
    payload: string;
    signature: string | null;
    // el secreto con el que se verifica y el account al que pertenece van juntos:
    // quien llama los saca de la misma fila (o de la misma configuración)
    secret: string;
    accountId: string;
  },
  deps: BillingDeps
): Promise<BillingResponse> {
  if (!verifyStripeSignature(input.payload, input.signature, input.secret)) {
    return { status: 400, body: { error: "signature" } };
  }
  const event = parseStripeEvent(input.payload);
  if (!event) return { status: 400, body: { error: "payload" } };
  return processStripeEvent(deps, input.accountId, event);
}
