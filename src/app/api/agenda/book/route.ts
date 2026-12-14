import { busyRanges, createMeetEvent } from "@/lib/google";
import { adminClient } from "@/lib/supabase/admin";
import { NextResponse, type NextRequest } from "next/server";
import { notifySetter } from "@/lib/setter";
import { fmtDate, fmtTime } from "@/lib/crm";
import { isRecord, readJsonObject } from "@/lib/validate";
import {
  captchaValido,
  clientIp,
  limiteReserva,
  linea,
  parrafo,
} from "../proteccion";

const SLOT_MS = 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Única puerta de reserva pública: valida contra horarios + citas + Google free/busy
export async function POST(request: NextRequest) {
  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "invalid" }, { status: 400 });

  // Todo lo que escribe el visitante acaba en el CRM, en el webhook del setter y (nombre
  // y objetivo) en la invitación de Calendar que sale desde la cuenta del coach (N12):
  // se valida campo a campo, en una línea salvo el objetivo, y con tope.
  const form = isRecord(body.form) ? body.form : {};
  const full_name = linea(body.full_name, 120);
  const email = linea(body.email, 254);
  const phone = linea(body.phone, 30);
  const instagram = linea(body.instagram, 100);
  const objetivo = parrafo(form.objetivo, 1000);
  const tiempo = linea(form.tiempo, 200);
  const probado = linea(form.probado, 200);
  // un código de referido raro (p. ej. pegado con un punto detrás) no bloquea la
  // reserva: simplemente no cuenta
  const ref = linea(body.ref, 20) ?? "";
  const refCode = /^[A-Za-z0-9-]+$/.test(ref) ? ref.toUpperCase() : "";
  const startsRaw =
    typeof body.starts_at === "string" && body.starts_at.length <= 40
      ? body.starts_at
      : "";
  const startMs = Date.parse(startsRaw);
  if (
    full_name === null ||
    full_name.length < 2 ||
    // obligatorio: es la clave del límite por email (el formulario ya lo pedía)
    email === null ||
    !EMAIL_RE.test(email) ||
    phone === null ||
    (phone !== "" && !/^[0-9+ ()\-./]+$/.test(phone)) ||
    instagram === null ||
    objetivo === null ||
    tiempo === null ||
    probado === null ||
    !Number.isFinite(startMs)
  ) {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const starts_at = new Date(startMs).toISOString();

  const admin = adminClient();
  // multi-tenant: el account del landing sale del host
  const host = request.headers.get("host") ?? "";
  const { data: account, error: accountError } = await admin.rpc(
    "account_by_host",
    { p_host: host }
  );
  if (accountError) return NextResponse.json({ error: "db" }, { status: 500 });
  if (!account) {
    return NextResponse.json({ error: "unknown_host" }, { status: 404 });
  }

  // Captcha antes que el límite: si no, un bot sin captcha gastaría el cupo del negocio
  // (y el del email de la víctima) y dejaría fuera a los leads de verdad.
  const ip = clientIp(request);
  if (!(await captchaValido(body.turnstile_token, ip))) {
    return NextResponse.json({ error: "captcha" }, { status: 403 });
  }
  const limite = await limiteReserva(admin, account, "book", ip, email);
  if (limite === "limit") {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  if (limite === "error") {
    // falla cerrado: sin poder contar no se manda ninguna invitación
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }

  const { data: slotsData, error: slotsError } = await admin.rpc(
    "available_slots",
    { p_account: account, days_ahead: 60 }
  );
  if (slotsError) return NextResponse.json({ error: "db" }, { status: 500 });
  const slots = slotsData ?? [];
  const candidates = slots.filter(
    (s) => new Date(s.starts_at).getTime() === startMs
  );

  // descartar closers ocupados en su Google Calendar
  let closerId: string | null = null;
  for (const c of candidates) {
    const busy = await busyRanges(
      c.closer_id,
      c.starts_at,
      new Date(new Date(c.starts_at).getTime() + SLOT_MS).toISOString()
    );
    if (!busy.length) {
      closerId = c.closer_id;
      break;
    }
  }
  if (!closerId) {
    return NextResponse.json({ error: "slot_taken" }, { status: 409 });
  }

  // RET-03: si viene de un enlace de referido (?ref=CODIGO), resolver el
  // cliente referidor; un código inválido no bloquea la reserva
  let referredBy: string | null = null;
  if (refCode) {
    const { data: referrer, error: referrerError } = await admin
      .from("clients")
      .select("id")
      .eq("referral_code", refCode)
      .eq("account_id", account)
      .is("archived_at", null)
      .maybeSingle();
    // tampoco bloquea si falla la búsqueda, pero queda constancia: es un referido perdido
    if (referrerError) console.error("agenda/book referido", referrerError.message);
    referredBy = referrer?.id ?? null;
  }

  const { data: lead, error: leadError } = await admin
    .from("leads")
    .insert({
      account_id: account,
      full_name,
      email,
      phone,
      instagram,
      // solo las preguntas del formulario de reserva, nada más del cuerpo
      form: { objetivo, tiempo, probado },
      source: referredBy ? "referido" : "landing",
      referred_by: referredBy,
    })
    .select("id")
    .single();
  if (leadError) return NextResponse.json({ error: "db" }, { status: 500 });

  const { data: appt, error: apptError } = await admin
    .from("appointments")
    .insert({ account_id: account, lead_id: lead.id, closer_id: closerId, starts_at })
    .select("id")
    .single();
  if (apptError) {
    const { error } = await admin.from("leads").delete().eq("id", lead.id);
    if (error) console.error("agenda/book lead sin cita sin borrar", lead.id, error.message);
    return NextResponse.json({ error: "slot_taken" }, { status: 409 });
  }

  // EXT-03: el lead ya agendó -> el setter desactiva su automatización
  notifySetter("lead.booked", {
    id: lead.id,
    account_id: account,
    full_name,
    email,
    phone,
  });

  // Evento de Calendar con Meet (si el closer tiene Google conectado). Se sigue invitando
  // al email del lead como hasta ahora: dejar de hacerlo es decisión de producto.
  const event = await createMeetEvent(closerId, {
    summary: `Llamada de valoración — ${full_name}`,
    description: objetivo,
    start: starts_at,
    end: new Date(startMs + SLOT_MS).toISOString(),
    attendeeEmail: email,
  });
  if (event?.meetLink) {
    const { error } = await admin
      .from("appointments")
      .update({ meet_link: event.meetLink })
      .eq("id", appt.id);
    if (error) console.error("agenda/book meet_link", error.message);
  }

  const { data: team, error: teamError } = await admin
    .from("profiles")
    .select("id")
    .eq("account_id", account)
    .in("role", ["admin", "comercial"]);
  if (teamError) console.error("agenda/book equipo", teamError.message);
  if (team?.length) {
    const { error } = await admin.from("notifications").insert(
      team.map((t) => ({
        account_id: account,
        user_id: t.id,
        title: "Nuevo lead agendado",
        body: `${full_name} — ${fmtDate(starts_at)} ${fmtTime(starts_at)}`,
        link: "/leads",
      }))
    );
    if (error) console.error("agenda/book avisos", error.message);
  }

  return NextResponse.json({ id: appt.id });
}
