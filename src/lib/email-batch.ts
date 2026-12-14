// Envío por lotes con la API batch de Resend (POST /emails/batch): hasta 100 correos por
// petición, cada uno con su destinatario, asunto y html. Para los crons que mandan un
// correo por cliente: uno a uno, mil clientes eran mil peticiones en serie (auditoría A10).
//
// Un lote es todo o nada. Resend valida el lote entero y, si un correo no vale, no manda
// ninguno. Por eso quien llama:
//   · filtra antes las direcciones imposibles (isPlausibleEmail), para que un email mal
//     escrito en una ficha no tumbe a los otros 99;
//   · si el lote falla, trata todos sus correos como no enviados.
//
// Sin dependencias: fetch, como lib/resend.ts. Mismo remitente que allí.

export const RESEND_BATCH_MAX = 100;

const DEFAULT_FROM = "EnUno <enuno@entellya.com>";
const ENDPOINT = "https://api.resend.com/emails/batch";

// Resend limita las peticiones por segundo y responde 429 con Retry-After: se espera y se
// reintenta el mismo lote. Más allá de esto, mejor fallar y que se vea.
const MAX_RETRIES_429 = 2;
const MAX_WAIT_MS = 5_000;
// Una petición colgada no debe comerse el maxDuration del cron entero.
const TIMEOUT_MS = 30_000;

export type BatchEmail = {
  to: string;
  subject: string;
  html: string;
  from?: string;
};

export type BatchResult =
  | { ok: true; ids: string[] }
  // status null: no hubo respuesta (sin red, timeout) o falta la clave
  | { ok: false; status: number | null; error: string };

// Lo justo para que Resend no rechace el lote por el formato: algo@algo.algo, sin espacios.
// No valida que el buzón exista.
export function isPlausibleEmail(email: string | null | undefined): email is string {
  return typeof email === "string" && /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email);
}

export function chunk<T>(items: readonly T[], size = RESEND_BATCH_MAX): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function retryAfterMs(header: string | null): number {
  const seconds = Number(header);
  if (!Number.isFinite(seconds) || seconds < 0) return 1_000;
  return Math.min(seconds * 1_000, MAX_WAIT_MS);
}

function errorOf(body: unknown, status: number): string {
  const message =
    body && typeof body === "object" && "message" in body ? String(body.message) : "";
  return (message || `HTTP ${status}`).slice(0, 300);
}

/**
 * Manda un lote de como mucho RESEND_BATCH_MAX correos en una sola petición. Nunca lanza:
 * cualquier fallo vuelve como `{ ok: false }` y, entonces, no hay que dar por enviado
 * ninguno del lote.
 *
 * Ojo: si Resend acepta el lote pero la respuesta no llega (timeout, corte de red), esto
 * también dice `ok: false` aunque los correos hayan salido. Es el único caso en que quien
 * reintente puede duplicar.
 */
export async function sendEmailBatch(emails: readonly BatchEmail[]): Promise<BatchResult> {
  if (!emails.length) return { ok: true, ids: [] };
  if (emails.length > RESEND_BATCH_MAX) {
    return { ok: false, status: null, error: `lote de ${emails.length} (máximo ${RESEND_BATCH_MAX})` };
  }
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, status: null, error: "no_resend_key" };

  const body = JSON.stringify(
    emails.map((e) => ({
      from: e.from ?? DEFAULT_FROM,
      to: [e.to],
      subject: e.subject,
      html: e.html,
    }))
  );

  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      return { ok: false, status: null, error: err instanceof Error ? err.message : String(err) };
    }
    if (res.status === 429 && attempt < MAX_RETRIES_429) {
      await new Promise((r) => setTimeout(r, retryAfterMs(res.headers.get("retry-after"))));
      continue;
    }
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, status: res.status, error: errorOf(json, res.status) };
    const data =
      json && typeof json === "object" && "data" in json && Array.isArray(json.data)
        ? (json.data as { id?: unknown }[])
        : [];
    return { ok: true, ids: data.map((d) => String(d?.id ?? "")) };
  }
}
