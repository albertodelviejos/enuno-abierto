// Cliente mínimo de Stripe con fetch (sin SDK: dos llamadas y verificación de firma)
import { createHmac, timingSafeEqual } from "crypto";

const API = "https://api.stripe.com/v1";

async function stripePost(
  secretKey: string,
  path: string,
  params: Record<string, string>
) {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params),
  });
  if (!res.ok) throw new Error(`Stripe ${path}: ${await res.text()}`);
  return res.json();
}

export async function createPaymentLink(
  secretKey: string,
  opts: {
    name: string;
    amountCents: number;
    metadata: Record<string, string>;
    // si se indica, el link crea una SUSCRIPCIÓN que cobra cada N meses
    // (fraccionado con cobro automático) en vez de un pago único
    intervalMonths?: number;
  }
): Promise<{ id: string; url: string }> {
  const priceParams: Record<string, string> = {
    currency: "eur",
    unit_amount: String(opts.amountCents),
    "product_data[name]": opts.name,
  };
  if (opts.intervalMonths) {
    priceParams["recurring[interval]"] = "month";
    priceParams["recurring[interval_count]"] = String(opts.intervalMonths);
  }
  const price = await stripePost(secretKey, "/prices", priceParams);
  const params: Record<string, string> = {
    "line_items[0][price]": price.id,
    "line_items[0][quantity]": "1",
  };
  for (const [k, v] of Object.entries(opts.metadata)) {
    params[`metadata[${k}]`] = v;
    if (opts.intervalMonths) params[`subscription_data[metadata][${k}]`] = v;
  }
  const link = await stripePost(secretKey, "/payment_links", params);
  return { id: link.id, url: link.url };
}

// Forma de un id de suscripción de Stripe. clients.stripe_subscription_id lo puede
// escribir el equipo con un update directo a clients (la RLS no limita columnas): sin
// esta comprobación, un valor como «../customers/cus_X» convertía la cancelación en un
// DELETE de otro recurso de la cuenta de Stripe del negocio (P3 de la auditoría de
// diciembre de 2026). Si no cuadra, se lanza sin llamar a Stripe.
const SUBSCRIPTION_ID = /^sub_[A-Za-z0-9]+$/;

export async function cancelSubscription(secretKey: string, id: string) {
  if (!SUBSCRIPTION_ID.test(id)) {
    throw new Error("Stripe cancel: id de suscripción no válido");
  }
  const res = await fetch(`${API}/subscriptions/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${secretKey}` },
  });
  // si ya estaba cancelada, Stripe devuelve error: lo tratamos como éxito
  if (!res.ok && res.status !== 404) {
    const body = await res.text();
    if (!body.includes("canceled")) throw new Error(`Stripe cancel: ${body}`);
  }
}

// Antigüedad máxima de una firma. Sin este límite, una petición firmada que alguien
// capture se puede reenviar para siempre (§15 de la auditoría de septiembre). Es la
// tolerancia por defecto de las librerías de Stripe; Calendly recomienda menos aún.
export const SIGNATURE_TOLERANCE_SECONDS = 300;

// Cabecera "t=<unix>,v1=<hex>[,v1=<hex>…]": la usan Stripe y Calendly. Puede traer
// varias v1 mientras se rota el secreto; basta con que una cuadre.
export function verifyStripeSignature(
  payload: string,
  header: string | null,
  secret: string,
  opts: { toleranceSeconds?: number; nowSeconds?: number } = {}
): boolean {
  // un secreto vacío firmaría con clave "": cualquiera podría falsificar la firma
  if (!header || !secret) return false;
  let timestamp: string | null = null;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq <= 0) return false;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "t") {
      if (timestamp !== null || !/^\d{1,12}$/.test(value)) return false;
      timestamp = value;
    } else if (key === "v1") {
      if (!/^[0-9a-f]{64}$/.test(value)) return false;
      signatures.push(value);
    }
    // otros esquemas (v0 en modo test) no cuentan
  }
  if (timestamp === null || !signatures.length) return false;

  const tolerance = opts.toleranceSeconds ?? SIGNATURE_TOLERANCE_SECONDS;
  const now = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - Number(timestamp)) > tolerance) return false;

  const expected = Buffer.from(
    createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex")
  );
  // mismo largo garantizado por la regex: timingSafeEqual no lanza
  return signatures.some((s) => timingSafeEqual(expected, Buffer.from(s)));
}
