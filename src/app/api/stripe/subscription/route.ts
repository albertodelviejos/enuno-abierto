import { requireStaffApi } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { cancelSubscription } from "@/lib/stripe";
import { isUuid, readJsonObject } from "@/lib/validate";
import { NextResponse, type NextRequest } from "next/server";

// Cancela el cobro automático (suscripción de plazos) de un cliente.
export async function POST(request: NextRequest) {
  // rol en el negocio ACTIVO: un staff de A con B activo (donde es cliente) no cancela en B
  const auth = await requireStaffApi(["admin", "comercial"]);
  if (!auth.ok) return auth.response;

  const clientId = (await readJsonObject(request))?.client_id;
  if (!isUuid(clientId)) {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }

  const admin = adminClient();
  const account = auth.accountId;
  const { data: secret, error: secretError } = await admin
    .from("account_secrets")
    .select("stripe_secret_key")
    .eq("account_id", account)
    .maybeSingle();
  if (secretError) return NextResponse.json({ error: "db" }, { status: 500 });
  if (!secret?.stripe_secret_key) {
    return NextResponse.json({ error: "stripe_not_configured" }, { status: 400 });
  }
  const { data: client, error: clientError } = await admin
    .from("clients")
    .select("stripe_subscription_id")
    .eq("id", clientId)
    .eq("account_id", account)
    .maybeSingle();
  if (clientError) return NextResponse.json({ error: "db" }, { status: 500 });
  if (!client?.stripe_subscription_id) {
    return NextResponse.json({ error: "no_subscription" }, { status: 404 });
  }

  try {
    await cancelSubscription(secret.stripe_secret_key, client.stripe_subscription_id);
  } catch {
    return NextResponse.json({ error: "stripe" }, { status: 502 });
  }
  // solo se borra el id cuando Stripe ya ha confirmado la cancelación (arriba)
  const { error } = await admin
    .from("clients")
    .update({ stripe_subscription_id: null })
    .eq("id", clientId)
    .eq("account_id", account)
    .eq("stripe_subscription_id", client.stripe_subscription_id);
  if (error) return NextResponse.json({ error: "db" }, { status: 500 });

  return NextResponse.json({ ok: true });
}
