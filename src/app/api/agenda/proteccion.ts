// Protección de la reserva pública contra abuso (docs/AUDITORIA-2026-12-13.md N12):
// límite por IP/email/negocio en la base (check_booking_rate), Turnstile opcional y caché
// corta de los huecos. Sin dependencias: crypto de Node y fetch.
import { createHmac } from "node:crypto";
import type { adminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof adminClient>;

// IP del visitante. En Vercel la plataforma reescribe x-forwarded-for (no se puede
// falsear desde fuera). Detrás de otro proxy (un dominio propio con Cloudflare en modo
// proxy) sería la IP del proxy: el límite por IP se vuelve compartido, pero el de email y
// el de negocio siguen valiendo.
export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || request.headers.get("x-real-ip")?.trim() || "desconocida";
}

// HMAC y no un sha256 a secas: todas las IPv4 se recorren en minutos, y un hash sin clave
// se deshace por fuerza bruta. La clave es la service role porque ya es secreta y existe
// en todo entorno donde corre esto; si se rota, los contadores empiezan de cero.
export function huella(tipo: "ip" | "email", valor: string): string {
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "")
    .update(`${tipo}:${valor.trim().toLowerCase()}`)
    .digest("hex");
}

// El buzón real detrás de un email, solo para contar: "ana+1@x" y "ana+2@x" llegan al
// mismo sitio, y en Gmail los puntos no cuentan. Sin esto, el límite por email no frena
// el envío de invitaciones a una misma víctima.
function buzon(email: string): string {
  const [local, dominio = ""] = email.trim().toLowerCase().split("@");
  let usuario = local.split("+")[0];
  if (dominio === "gmail.com" || dominio === "googlemail.com") {
    usuario = usuario.replace(/\./g, "");
    return `${usuario}@gmail.com`;
  }
  return `${usuario}@${dominio}`;
}

// "ok" | "limit" | "error". Anota el intento si pasa (lo hace check_booking_rate, de
// forma atómica: dos peticiones a la vez no se cuelan las dos por el último hueco).
export async function limiteReserva(
  admin: Admin,
  account: string,
  kind: "book" | "slots",
  ip: string,
  email?: string
): Promise<"ok" | "limit" | "error"> {
  const { data, error } = await admin.rpc("check_booking_rate", {
    p_account: account,
    p_kind: kind,
    p_ip_hash: huella("ip", ip),
    // sin email se omite y vale el default de la función (null)
    p_email_hash: email ? huella("email", buzon(email)) : undefined,
  });
  if (error) {
    console.error("check_booking_rate", error.message);
    return "error";
  }
  return data === "ok" ? "ok" : "limit";
}

// Cloudflare Turnstile, solo si TURNSTILE_SECRET_KEY está definida (si no, se reserva
// como antes y solo queda el límite). Falla cerrado: sin respuesta clara de Cloudflare,
// no hay reserva.
export async function captchaValido(token: unknown, ip: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  // los tokens de Turnstile miden como mucho 2048 caracteres
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  const form = new URLSearchParams({ secret, response: token });
  if (ip !== "desconocida") form.set("remoteip", ip);
  try {
    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      { method: "POST", body: form, signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return false;
    const json = (await res.json()) as { success?: unknown };
    return json.success === true;
  } catch {
    return false;
  }
}

// Caché de huecos por host, en memoria de la instancia. Cada consulta de /slots hace un
// freeBusy de Google por closer: con esto, una ráfaga contra la misma landing cuesta como
// mucho una tanda por minuto y por instancia. La reserva comprueba el hueco de verdad,
// así que un hueco recién ocupado que siga aquí acaba en un 409, no en una doble cita.
export type Slot = { starts_at: string; closer_id: string };
const SLOTS_TTL_MS = 60_000;
const SLOTS_MAX_HOSTS = 500;
const slotsCache = new Map<string, { at: number; slots: Slot[] }>();

export function huecosEnCache(host: string): Slot[] | null {
  const hit = slotsCache.get(host);
  if (!hit) return null;
  if (Date.now() - hit.at > SLOTS_TTL_MS) {
    slotsCache.delete(host);
    return null;
  }
  return hit.slots;
}

export function guardarHuecos(host: string, slots: Slot[]) {
  // Map recorre en orden de inserción: el primero es el más viejo
  if (slotsCache.size >= SLOTS_MAX_HOSTS && !slotsCache.has(host)) {
    const viejo = slotsCache.keys().next().value;
    if (viejo !== undefined) slotsCache.delete(viejo);
  }
  slotsCache.set(host, { at: Date.now(), slots });
}

// Texto de una línea: fuera saltos y caracteres de control. null = no vale (tipo o largo).
export function linea(v: unknown, max: number): string | null {
  if (v == null) return "";
  if (typeof v !== "string") return null;
  const s = v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return s.length > max ? null : s;
}

// Texto libre de varias líneas: conserva los saltos, quita el resto de control.
export function parrafo(v: unknown, max: number): string | null {
  if (v == null) return "";
  if (typeof v !== "string") return null;
  const s = v
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return s.length > max ? null : s;
}
