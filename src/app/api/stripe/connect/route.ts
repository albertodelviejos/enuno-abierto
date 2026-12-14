import { requireStaffApi } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { isOptionalText, readJsonObject } from "@/lib/validate";
import { NextResponse, type NextRequest } from "next/server";

// Guarda las claves de Stripe del account en account_secrets (tabla service-role only:
// authenticated no puede leerla ni escribirla). Solo el admin del account.
export async function POST(request: NextRequest) {
  const auth = await requireStaffApi(["admin"]);
  if (!auth.ok) return auth.response;
  const account = auth.accountId;

  const body = await readJsonObject(request);
  if (
    !body ||
    !isOptionalText(body.secret_key, 200) ||
    !isOptionalText(body.webhook_secret, 200)
  ) {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const secretKey = (body.secret_key ?? "").trim();
  const webhookSecret = (body.webhook_secret ?? "").trim();
  if (secretKey && !secretKey.startsWith("sk_")) {
    return NextResponse.json({ error: "invalid_key" }, { status: 400 });
  }

  const patch: { stripe_secret_key?: string; stripe_webhook_secret?: string } = {};
  if (secretKey) patch.stripe_secret_key = secretKey;
  if (webhookSecret) patch.stripe_webhook_secret = webhookSecret;
  if (!Object.keys(patch).length) {
    return NextResponse.json({ error: "empty" }, { status: 400 });
  }

  const { error } = await adminClient()
    .from("account_secrets")
    .upsert({ account_id: account, ...patch }, { onConflict: "account_id" });
  if (error) return NextResponse.json({ error: "db" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
