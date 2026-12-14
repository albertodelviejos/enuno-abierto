import { UUID, stripeWebhookResponse } from "@/lib/billing/http";
import { NextResponse, type NextRequest } from "next/server";

export const maxDuration = 60;

// Endpoint estático, de cuando cada coach tenía su propio despliegue: verifica con
// STRIPE_WEBHOOK_SECRET, que es el secreto de UNA cuenta de Stripe. Antes procesaba el
// evento en el negocio que dijera su payment_id, fuera cual fuera (§4 de la auditoría).
//
// Ahora sirve exactamente a un negocio, el de STRIPE_LEGACY_ACCOUNT_ID, que es a quien
// pertenece ese secreto. Sin esa variable responde 503 en vez de adivinar: Stripe
// reintenta durante días, así que configurarla tarde no pierde cobros.
// Los negocios nuevos usan /api/stripe/webhook/<accountId> (ver Ajustes).
export async function POST(request: NextRequest) {
  const accountId = process.env.STRIPE_LEGACY_ACCOUNT_ID ?? "";
  const secret = process.env.STRIPE_WEBHOOK_SECRET ?? "";
  if (!UUID.test(accountId) || !secret) {
    console.error("stripe webhook heredado: falta STRIPE_LEGACY_ACCOUNT_ID o STRIPE_WEBHOOK_SECRET");
    return NextResponse.json({ error: "legacy_endpoint_not_configured" }, { status: 503 });
  }
  return stripeWebhookResponse(request, accountId, secret);
}
