import { adminClient } from "@/lib/supabase/admin";
import { sendPushToUsers } from "@/lib/push";
import { chunk, isPlausibleEmail, sendEmailBatch } from "@/lib/email-batch";
import { mapPool } from "@/lib/pool";
import type { NextRequest } from "next/server";
import { isCronRequest } from "@/lib/cron";
import { cronResponse } from "@/lib/cron-response";
import { originLookup } from "@/lib/account-url";
import { emailSubject, escapeHtml, httpUrl } from "@/lib/escape-html";

// RSV-05: recordatorio de sesiones grupales — email a cada cliente con plaza
// reservada cuando faltan menos de booking_settings.reminder_hours horas (las de SU
// negocio; 24 si no las ha cambiado). Cada hora ("0 * * * *", en vercel.json).
//
// reminder_sent_at en la reserva es la marca, y se pone ANTES de enviar, como la de
// recordatorios (auditoría A10): por cada lote de hasta 100 reservas,
//   1. la reclama (update … where reminder_sent_at is null returning): solo vuelven las
//      reservas que nadie había marcado;
//   2. manda esos correos en una petición a la API batch de Resend;
//   3. si el envío falla, la quita para que la próxima hora lo reintente.
// Antes se marcaba después de enviar, reserva a reserva: dos pasadas a la vez mandaban
// el mismo correo dos veces, y si fallaba la marca se repetía a la hora siguiente.
// Autocorrectivo si el cron se salta una hora: lo pendiente sale en la siguiente.

// Lotes en serie más los push: tiempo de sobra.
export const maxDuration = 300;

// El default de la columna booking_settings.reminder_hours. Un negocio sin fila de
// ajustes, o con este valor, avisa con 24 h.
const DEFAULT_REMINDER_HOURS = 24;
const HOUR = 3_600_000;
// push en paralelo, sin abrir cien conexiones a la vez
const PUSH_PARALLEL = 8;
// PostgREST corta cada respuesta en max_rows (1000) sin avisar. Las reservas se leen por
// páginas, en orden de id, hasta una vacía: así no depende de cuánto valga max_rows.
const PAGE = 1000;

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("es-ES", {
    timeZone: "Europe/Madrid",
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });

type Session = {
  title: string;
  starts_at: string;
  duration_min: number;
  kind: string;
  location: string | null;
  meet_link: string | null;
};

// La plantilla del correo. Título, lugar y enlace los escribe el coach: van escapados, y
// en el href solo entra un http(s) (un «javascript:» guardado como enlace de Meet no llega
// al correo). El enlace a reservas lleva al host del negocio (A9).
function sessionEmail(fullName: string, s: Session, origin: string) {
  const first = fullName.split(" ")[0];
  const meet = httpUrl(s.meet_link);
  const where =
    s.kind === "online"
      ? meet
        ? `<p>Enlace: <a href="${escapeHtml(meet)}">${escapeHtml(meet)}</a></p>`
        : ""
      : s.location
        ? `<p>Lugar: ${escapeHtml(s.location)}</p>`
        : "";
  return {
    subject: emailSubject(`${first}, recuerda tu sesión: ${s.title}`),
    html: `<p>Hola ${escapeHtml(first)},</p>
<p>Te esperamos en <b>${escapeHtml(s.title)}</b> — ${fmt(s.starts_at)} (${s.duration_min} min).</p>
${where}
<p><a href="${escapeHtml(`${origin}/app/reservas`)}">Ver mis reservas</a></p>`,
  };
}

export async function GET(request: NextRequest) {
  if (!isCronRequest(request)) {
    return cronResponse("sesiones", { error: "auth" }, 401);
  }
  if (!process.env.RESEND_API_KEY) {
    return cronResponse("sesiones", { error: "no_resend_key" }, 503);
  }
  const admin = adminClient();

  // Antelación de cada negocio. Solo los que la han cambiado: el resto usa la de serie, y
  // así la lectura no crece con el número de negocios. Si falla no se manda nada: con la
  // antelación equivocada se avisaría antes de tiempo y la reserva quedaría ya marcada.
  const { data: custom, error: settingsError } = await admin
    .from("booking_settings")
    .select("account_id, reminder_hours")
    .neq("reminder_hours", DEFAULT_REMINDER_HOURS);
  if (settingsError) {
    return cronResponse("sesiones", { error: settingsError.message, step: "booking_settings" }, 500);
  }
  const hoursOf = new Map((custom ?? []).map((s) => [s.account_id, s.reminder_hours]));
  const maxHours = Math.max(DEFAULT_REMINDER_HOURS, ...hoursOf.values());

  const now = new Date();
  const horizon = new Date(now.getTime() + maxHours * HOUR);

  const bookingsPage = (after: string | null) => {
    const q = admin
      .from("session_bookings")
      .select(
        "id, account_id, clients!inner(full_name, email, status, user_id), group_sessions!inner(title, starts_at, duration_min, kind, location, meet_link, canceled_at)"
      )
      .eq("status", "reservada")
      .is("reminder_sent_at", null)
      .is("group_sessions.canceled_at", null)
      .gt("group_sessions.starts_at", now.toISOString())
      .lte("group_sessions.starts_at", horizon.toISOString());
    return (after ? q.gt("id", after) : q).order("id").limit(PAGE);
  };
  const bookings: NonNullable<Awaited<ReturnType<typeof bookingsPage>>["data"]> = [];
  for (let after: string | null = null; ; ) {
    const { data, error } = await bookingsPage(after);
    if (error) {
      return cronResponse("sesiones", { error: error.message }, 500);
    }
    if (!data.length) break;
    bookings.push(...data);
    after = data[data.length - 1].id;
  }

  // La ventana de la consulta es la del negocio que más antelación pide; aquí cada reserva
  // se queda con la de su negocio.
  const due = bookings.filter((b) => {
    const hours = hoursOf.get(b.account_id) ?? DEFAULT_REMINDER_HOURS;
    return new Date(b.group_sessions.starts_at).getTime() <= now.getTime() + hours * HOUR;
  });
  // Sin email no hay a quién mandar (como antes); con uno imposible, Resend rechazaría el
  // lote entero: se queda fuera y se cuenta.
  const withEmail = due.filter((b) => b.clients?.email);
  const candidates = withEmail.filter((b) => isPlausibleEmail(b.clients.email));
  const invalidEmail = withEmail.length - candidates.length;

  // Host de cada negocio para el enlace del correo. Si no se puede leer, el enlace cae a
  // enuno.app y el aviso sale igual.
  let originOf = originLookup(null);
  const accountIds = [...new Set(candidates.map((b) => b.account_id))];
  if (accountIds.length) {
    const { data: hosts, error: hostsError } = await admin
      .from("accounts")
      .select("id, slug, custom_domain")
      .in("id", accountIds);
    if (hostsError) console.error("sesiones: negocios sin leer", hostsError.message);
    originOf = originLookup(hosts);
  }

  let sent = 0;
  let failed = 0;
  let alreadySent = 0;
  let unmarkFailed = 0;
  const errors = new Set<string>();

  for (const group of chunk(candidates)) {
    const ids = group.map((b) => b.id);
    // 1. reclamar
    const { data: claimed, error: claimError } = await admin
      .from("session_bookings")
      .update({ reminder_sent_at: now.toISOString() })
      .in("id", ids)
      .is("reminder_sent_at", null)
      .select("id");
    if (claimError) {
      failed += group.length;
      errors.add(`reclamar: ${claimError.message}`);
      continue;
    }
    const claimedIds = new Set((claimed ?? []).map((r) => r.id));
    alreadySent += group.length - claimedIds.size;
    const mine = group.filter((b) => claimedIds.has(b.id));
    if (!mine.length) continue;

    // 2. enviar
    const result = await sendEmailBatch(
      mine.map((b) => ({ to: b.clients.email!, ...sessionEmail(b.clients.full_name, b.group_sessions, originOf(b.account_id)) }))
    );
    if (!result.ok) {
      // 3. deshacer
      failed += mine.length;
      errors.add(`resend ${result.status ?? "sin respuesta"}: ${result.error}`);
      const { error: unmarkError } = await admin
        .from("session_bookings")
        .update({ reminder_sent_at: null })
        .in("id", [...claimedIds]);
      if (unmarkError) {
        unmarkFailed += mine.length;
        errors.add(`deshacer marcas: ${unmarkError.message}`);
      }
      continue;
    }
    sent += mine.length;

    // CHT2-06: web push además del email (no-op sin claves VAPID). Best effort: un push
    // que falla no deshace el correo ni para el resto.
    await mapPool(mine, PUSH_PARALLEL, async (b) => {
      if (!b.clients.user_id) return;
      await sendPushToUsers([b.clients.user_id], {
        title: `Recuerda tu sesión: ${b.group_sessions.title}`,
        body: `${fmt(b.group_sessions.starts_at)} (${b.group_sessions.duration_min} min)`,
        url: "/app/reservas",
        tag: `reserva-${b.id}`,
      }).catch((err) => console.error("sesiones: push", err instanceof Error ? err.message : err));
    });
  }

  return cronResponse(
    "sesiones",
    {
      due: due.length,
      sent,
      failed,
      already_sent: alreadySent,
      ...(invalidEmail ? { invalid_email: invalidEmail } : {}),
      ...(unmarkFailed ? { unmark_failed: unmarkFailed } : {}),
      ...(errors.size ? { errors: [...errors].slice(0, 5) } : {}),
    },
    failed ? 500 : 200
  );
}
