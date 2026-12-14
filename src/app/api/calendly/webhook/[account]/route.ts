import { adminClient } from "@/lib/supabase/admin";
// Calendly firma igual que Stripe: HMAC-SHA256 sobre "t.payload" con header t=...,v1=...
import { verifyStripeSignature as verifySignature } from "@/lib/stripe";
import { fmtDate, fmtTime } from "@/lib/crm";
import { isUuid } from "@/lib/validate";
import { NextResponse, type NextRequest } from "next/server";

// Un fallo de la base es un 500: Calendly reintenta el webhook, y la comprobación de
// idempotencia de abajo evita duplicar la cita si el primer intento llegó a escribirla.
const dbError = () => NextResponse.json({ error: "db" }, { status: 500 });

// Multi-tenant: cada coach conecta su propio Calendly y apunta su webhook a
// /api/calendly/webhook/<accountId>. El account sale del path; la signing_key,
// el closer y todos los inserts se scopean a ese account.
type CalendlyPayload = {
  event: string;
  payload: {
    name?: string;
    email?: string;
    text_reminder_number?: string | null;
    questions_and_answers?: { question: string; answer: string }[];
    scheduled_event?: {
      start_time?: string;
      location?: { join_url?: string };
      event_memberships?: { user_email?: string }[];
    };
  };
};

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ account: string }> }
) {
  const { account } = await params;
  if (!isUuid(account)) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const payload = await request.text();
  const admin = adminClient();

  // signing_key del account (la guardada al conectar Calendly desde Ajustes). Sin
  // caer al CALENDLY_WEBHOOK_SECRET de la plataforma: ese secreto no es de ningún
  // negocio, y con él quien lo tuviera firmaba eventos para todos los que aún no
  // tuvieran clave propia (P3 de la auditoría de diciembre de 2026). Sin clave, 400.
  const { data: settings, error: settingsError } = await admin
    .from("calendly_settings")
    .select("signing_key")
    .eq("account_id", account)
    .maybeSingle();
  if (settingsError) return dbError();
  const secret = settings?.signing_key;
  if (!secret) return NextResponse.json({ error: "signature" }, { status: 400 });

  const valid = verifySignature(
    payload,
    request.headers.get("calendly-webhook-signature"),
    secret
  );
  if (!valid) return NextResponse.json({ error: "signature" }, { status: 400 });

  const event = JSON.parse(payload) as CalendlyPayload;
  const p = event.payload;
  const startsAt = p.scheduled_event?.start_time;
  const email = (p.email ?? "").trim();

  if (!startsAt || !["invitee.created", "invitee.canceled"].includes(event.event)) {
    return NextResponse.json({ received: true });
  }

  if (event.event === "invitee.canceled") {
    const { data: appts, error: apptsError } = await admin
      .from("appointments")
      .select("id, lead_id, leads(email)")
      .eq("account_id", account)
      .eq("starts_at", startsAt);
    if (apptsError) return dbError();
    const match = appts?.find(
      (a) =>
        (a.leads?.email ?? "").toLowerCase() ===
        email.toLowerCase()
    );
    if (match) {
      const { error: apptError } = await admin
        .from("appointments")
        .update({ status: "cancelada" })
        .eq("id", match.id);
      if (apptError) return dbError();
      const { error: leadError } = await admin
        .from("leads")
        .update({ status: "cancelado" })
        .eq("id", match.lead_id);
      if (leadError) return dbError();
    }
    return NextResponse.json({ received: true });
  }

  // idempotencia: mismo invitado + misma hora ya registrado -> no duplicar
  const { data: existing, error: existingError } = await admin
    .from("appointments")
    .select("id, leads(email)")
    .eq("account_id", account)
    .eq("starts_at", startsAt);
  if (existingError) return dbError();
  if (
    existing?.some(
      (a) =>
        (a.leads?.email ?? "").toLowerCase() ===
        email.toLowerCase()
    )
  ) {
    return NextResponse.json({ received: true });
  }

  // closer = miembro del account cuyo email coincide con el host de Calendly;
  // si no, el primer admin del account
  const hostEmail = p.scheduled_event?.event_memberships?.[0]?.user_email ?? "";
  let closerId: string | null = null;
  if (hostEmail) {
    const { data: pid, error: pidError } = await admin.rpc("profile_id_by_email", {
      p_email: hostEmail,
    });
    if (pidError) return dbError();
    if (pid) {
      const { data: prof, error: profError } = await admin
        .from("profiles")
        .select("id")
        .eq("id", pid)
        .eq("account_id", account)
        .maybeSingle();
      if (profError) return dbError();
      closerId = prof?.id ?? null;
    }
  }
  if (!closerId) {
    const { data: admins, error: adminsError } = await admin
      .from("profiles")
      .select("id")
      .eq("account_id", account)
      .eq("role", "admin")
      .limit(1);
    if (adminsError) return dbError();
    closerId = admins?.[0]?.id ?? null;
  }
  if (!closerId) return NextResponse.json({ received: true });

  const form: Record<string, string> = {};
  for (const qa of p.questions_and_answers ?? []) {
    form[qa.question] = qa.answer;
  }

  const { data: lead, error: leadError } = await admin
    .from("leads")
    .insert({
      account_id: account,
      full_name: (p.name ?? "Sin nombre").slice(0, 120),
      email,
      phone: p.text_reminder_number ?? "",
      form,
      source: "calendly",
    })
    .select("id")
    .single();
  if (leadError) return dbError();

  // Sin cita el reintento de Calendly no la encontraría y crearía otro lead: se quita el
  // que acaba de entrar y se pide el reintento.
  const { error: apptError } = await admin.from("appointments").insert({
    account_id: account,
    lead_id: lead.id,
    closer_id: closerId,
    starts_at: startsAt,
    meet_link: p.scheduled_event?.location?.join_url ?? "",
  });
  if (apptError) {
    const { error } = await admin.from("leads").delete().eq("id", lead.id);
    if (error) console.error("calendly: lead sin cita sin borrar", lead.id, error.message);
    return dbError();
  }

  // Los avisos no se reintentan (el reintento vería la cita y saldría antes): si fallan,
  // queda en el log.
  const { data: team, error: teamError } = await admin
    .from("profiles")
    .select("id")
    .eq("account_id", account)
    .in("role", ["admin", "comercial"]);
  if (teamError) console.error("calendly: equipo", teamError.message);
  if (team?.length) {
    const { error } = await admin.from("notifications").insert(
      team.map((t) => ({
        account_id: account,
        user_id: t.id,
        title: "Nuevo lead agendado (Calendly)",
        body: `${p.name ?? ""} — ${fmtDate(startsAt)} ${fmtTime(startsAt)}`,
        link: "/leads",
      }))
    );
    if (error) console.error("calendly: avisos", error.message);
  }

  return NextResponse.json({ received: true });
}
