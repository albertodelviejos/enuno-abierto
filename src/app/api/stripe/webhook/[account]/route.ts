import { adminClient } from "@/lib/supabase/admin";
import { UUID, stripeWebhookResponse } from "@/lib/billing/http";
import { NextResponse, type NextRequest } from "next/server";

// Margen de sobra para Stripe + base de datos; el cerrojo de stripe_events dura 5 min
export const maxDuration = 60;

// Webhook de Stripe por-account: cada coach (con su propia cuenta de Stripe) apunta su
// webhook a /api/stripe/webhook/<accountId>; se verifica con su stripe_webhook_secret
// guardado en account_secrets, y el evento se procesa SOLO dentro de ese account
// (lib/billing), que es el dueño del secreto.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ account: string }> }
) {
  const { account } = await params;
  if (!UUID.test(account)) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const admin = adminClient();

  const { data: secret, error } = await admin
    .from("account_secrets")
    .select("stripe_webhook_secret")
    .eq("account_id", account)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "retry" }, { status: 500 });

  // El secreto del env es de UNA cuenta de Stripe (la del endpoint heredado). Antes
  // servía de comodín para cualquier account sin secreto propio, o sea que esa cuenta
  // podía firmar eventos para todos. Ahora solo vale para el account declarado.
  const legacy =
    account.toLowerCase() === (process.env.STRIPE_LEGACY_ACCOUNT_ID ?? "").toLowerCase()
      ? process.env.STRIPE_WEBHOOK_SECRET
      : undefined;
  const webhookSecret = secret?.stripe_webhook_secret || legacy;
  if (!webhookSecret) {
    return NextResponse.json({ error: "signature" }, { status: 400 });
  }

  return stripeWebhookResponse(request, account, webhookSecret, admin);
}
