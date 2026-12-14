import { requireStaffApi } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { createPaymentLink } from "@/lib/stripe";
import {
  isInt,
  isNumberIn,
  isOneOf,
  isOptionalText,
  isOptionalUuid,
  readJsonObject,
} from "@/lib/validate";
import { NextResponse, type NextRequest } from "next/server";
import { accountUrlById } from "@/lib/account-url-server";

const PAYMENT_MODES = ["completo", "fraccionado"] as const;

export async function POST(request: NextRequest) {
  // El rol en el negocio ACTIVO (my_role), no el de profiles: un staff de A que tiene
  // activo B, donde es cliente, no cobra en nombre de B.
  const auth = await requireStaffApi(["admin", "comercial"]);
  if (!auth.ok) return auth.response;

  const body = await readJsonObject(request);
  // "" cuenta como ausente, como hasta ahora
  const leadId = body?.lead_id || null;
  const clientId = body?.client_id || null;
  const planId = body?.plan_id || null;
  const paymentMode = body?.payment_mode ?? "completo";
  const months = body?.months;
  const price = body?.price;
  if (
    !body ||
    !isOptionalUuid(leadId) ||
    !isOptionalUuid(clientId) ||
    !isOptionalUuid(planId) ||
    // un destinatario, y solo uno: el pago es una venta (lead) o una renovación (cliente)
    !leadId === !clientId ||
    !isOptionalText(body.program, 200) ||
    !(body.program ?? "").trim() ||
    !isOneOf(PAYMENT_MODES, paymentMode) ||
    !isInt(months, 1, 36) ||
    !isNumberIn(price, 0, 1_000_000) ||
    !(price > 0)
  ) {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const program = (body.program ?? "").trim();

  const admin = adminClient();
  // multi-tenant: el account del actor (el activo) + su clave Stripe (cada coach su cuenta)
  const account = auth.accountId;

  // §5: el insert va con service role, que salta la RLS, y las FKs solo comprueban que
  // el UUID existe, no de quién es. Cada referencia se resuelve dentro del negocio del
  // actor; la de otro negocio se trata igual que una que no existe.
  if (leadId) {
    const { data, error } = await admin
      .from("leads")
      .select("id")
      .eq("id", leadId)
      .eq("account_id", account)
      .maybeSingle();
    if (error) return NextResponse.json({ error: "db" }, { status: 500 });
    if (!data) return NextResponse.json({ error: "lead_not_found" }, { status: 404 });
  }
  let client: { id: string; stripe_subscription_id: string | null } | null = null;
  if (clientId) {
    const { data, error } = await admin
      .from("clients")
      .select("id, stripe_subscription_id")
      .eq("id", clientId)
      .eq("account_id", account)
      .maybeSingle();
    if (error) return NextResponse.json({ error: "db" }, { status: 500 });
    if (!data) return NextResponse.json({ error: "client_not_found" }, { status: 404 });
    client = data;
  }
  let plan: { months: number; installments: number | null } | null = null;
  if (planId) {
    const { data, error } = await admin
      .from("plans")
      .select("months, installments")
      .eq("id", planId)
      .eq("account_id", account)
      .maybeSingle();
    if (error) return NextResponse.json({ error: "db" }, { status: 500 });
    if (!data) return NextResponse.json({ error: "plan_not_found" }, { status: 404 });
    plan = data;
  }

  const { data: secret, error: secretError } = await admin
    .from("account_secrets")
    .select("stripe_secret_key")
    .eq("account_id", account)
    .maybeSingle();
  if (secretError) return NextResponse.json({ error: "db" }, { status: 500 });
  if (!secret?.stripe_secret_key) {
    return NextResponse.json({ error: "stripe_not_configured" }, { status: 400 });
  }

  // Fraccionado = suscripción de Stripe: cobra el plazo cada N meses solo.
  // El intervalo sale del plan (duración / nº de plazos), no del cliente.
  let intervalMonths: number | undefined;
  if (paymentMode === "fraccionado" && plan) {
    if (plan.installments) {
      intervalMonths = Math.max(1, Math.round(plan.months / plan.installments));
    }
    // un cliente con cobro automático activo no puede abrir otra suscripción
    if (client?.stripe_subscription_id) {
      return NextResponse.json({ error: "subscription_exists" }, { status: 409 });
    }
  }

  const { data: payment, error } = await admin
    .from("payments")
    .insert({
      account_id: account,
      lead_id: leadId,
      client_id: clientId,
      kind: clientId ? "renovacion" : "venta",
      program,
      plan_id: planId,
      payment_mode: paymentMode,
      months,
      amount: price,
    })
    .select("id")
    .single();
  if (error) return NextResponse.json({ error: "db" }, { status: 500 });

  try {
    const link = await createPaymentLink(secret.stripe_secret_key, {
      name: intervalMonths
        ? `${program} — plazo (cada ${intervalMonths} ${intervalMonths === 1 ? "mes" : "meses"})`
        : `${program} — ${months} meses`,
      amountCents: Math.round(price * 100),
      metadata: { payment_id: payment.id },
      intervalMonths,
    });
    // el webhook compara el enlace del cobro con este: si no se guarda, no se entrega
    const { error: linkError } = await admin
      .from("payments")
      .update({ stripe_payment_link: link.id, stripe_url: link.url })
      .eq("id", payment.id)
      .eq("account_id", account);
    if (linkError) throw new Error(linkError.message);
    return NextResponse.json({
      id: payment.id,
      // en el host del negocio: APP_URL era una sola para todo el pool
      url: await accountUrlById(account, `/pago/${payment.id}`),
    });
  } catch {
    // sin enlace el pago no se puede cobrar: se quita para que no quede pendiente
    const { error: deleteError } = await admin
      .from("payments")
      .delete()
      .eq("id", payment.id)
      .eq("account_id", account);
    if (deleteError) {
      console.error("payment-link: pago sin enlace sin borrar", payment.id, deleteError.message);
    }
    return NextResponse.json({ error: "stripe" }, { status: 502 });
  }
}
