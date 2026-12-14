import { emailSubject, escapeHtml, httpUrl } from "./escape-html";

// Plantillas de los correos transaccionales que salen de rutas de la web. Puras (sin
// Next, Supabase ni Resend) para poder probar el escapado en
// scripts/test-escape-html.mjs: cada dato que viene de la base o de un formulario pasa
// por escapeHtml() en el cuerpo y por emailSubject() en el asunto.
//
// Los enlaces a la app (`url`, `link`) los construye quien llama con accountUrl()
// (src/lib/account-url.ts); aquí se escapan igualmente al meterlos en el href.

export type Email = { subject: string; html: string };

const fmtSession = (iso: string) =>
  new Date(iso).toLocaleString("es-ES", {
    timeZone: "Europe/Madrid",
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });

// Primer nombre de un nombre completo, con «hola» si no hay nada que usar.
export function firstName(fullName: unknown, fallback = ""): string {
  const first = String(fullName ?? "").trim().split(/\s+/)[0];
  return first || fallback;
}

// EQP-04: alta o reenvío del acceso de un miembro del equipo.
export function accessEmail(opts: {
  fullName: string | null | undefined;
  brandName: string;
  link: string;
}): Email {
  const first = firstName(opts.fullName, "hola");
  return {
    subject: emailSubject(`${first}, ya tienes acceso al panel de ${opts.brandName}`),
    html: `<p>Hola ${escapeHtml(first)},</p>
<p>Te hemos dado de alta en el panel de <b>${escapeHtml(opts.brandName)}</b>.</p>
<p><a href="${escapeHtml(opts.link)}">Entrar al panel</a></p>
<p style="opacity:.6;font-size:13px">El enlace caduca; si te da error, pide a tu admin que te lo reenvíe desde Equipo.</p>`,
  };
}

type SessionInfo = {
  title: string;
  starts_at: string;
  kind?: string | null;
  location?: string | null;
  meet_link?: string | null;
};

// Dónde es la sesión: enlace de Meet (solo si es http/https) o lugar.
function sessionWhere(s: SessionInfo): string {
  if (s.kind === "online") {
    const link = httpUrl(s.meet_link);
    return link
      ? `<p>Enlace: <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>`
      : "";
  }
  return s.location ? `<p>Lugar: ${escapeHtml(s.location)}</p>` : "";
}

// RSV-03: se libera una plaza y pasa a tenerla el primero de la lista de espera.
export function waitlistPromotedEmail(opts: {
  fullName: string;
  session: SessionInfo;
  url: string;
}): Email {
  const first = firstName(opts.fullName);
  const s = opts.session;
  return {
    subject: emailSubject(`${first}, ¡tienes plaza en ${s.title}!`),
    html: `<p>Hola ${escapeHtml(first)},</p>
<p>Se ha liberado una plaza y estabas la primera persona de la lista de espera:
tu reserva para <b>${escapeHtml(s.title)}</b> (${escapeHtml(fmtSession(s.starts_at))}) queda confirmada.</p>
${sessionWhere(s)}
<p><a href="${escapeHtml(opts.url)}">Ver mis reservas</a></p>`,
  };
}

// RSV-03: el equipo cancela la sesión entera; se avisa a cada reservado. Sale aunque no
// se haya podido leer la sesión (sin título ni hora).
export function sessionCancelledEmail(opts: {
  name: string;
  session: Pick<SessionInfo, "title" | "starts_at"> | null;
  url: string;
}): Email {
  const first = firstName(opts.name);
  const s = opts.session;
  return {
    subject: emailSubject(`Sesión cancelada: ${s?.title ?? ""}`),
    html: `<p>Hola ${escapeHtml(first)},</p>
<p>La sesión <b>${escapeHtml(s?.title ?? "")}</b>${
      s ? ` del ${escapeHtml(fmtSession(s.starts_at))}` : ""
    } se ha cancelado. Sentimos las molestias.</p>
<p><a href="${escapeHtml(opts.url)}">Reservar otra sesión</a></p>`,
  };
}
