import { adminClient } from "@/lib/supabase/admin";
import { requireStaffApi } from "@/lib/auth";
import { isText, readJsonObject } from "@/lib/validate";
import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "crypto";
import { accountUrlById } from "@/lib/account-url-server";

// Conecta Calendly: con un Personal Access Token del admin creamos la
// suscripción del webhook (invitee.created / invitee.canceled) apuntando a
// /api/calendly/webhook y guardamos la clave de firma. El token no se almacena.

const API = "https://api.calendly.com";

type CalendlyError = Error & { status?: number };

async function calendly(token: string, path: string, init?: RequestInit) {
  const res = await fetch(path.startsWith("http") ? path : `${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });
  if (res.status === 204) return null;
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err: CalendlyError = new Error(`calendly ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return body;
}

// ¿Es esta suscripción nuestro webhook para este negocio, en cualquier host?
function sameWebhook(callbackUrl: string, path: string) {
  try {
    return new URL(callbackUrl).pathname === path;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  const token = (await readJsonObject(request))?.token;
  // un Personal Access Token de Calendly es un JWT de unos cientos de caracteres
  if (!isText(token, 4000) || !token.trim()) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const auth = await requireStaffApi(["admin"]);
  if (!auth.ok) return auth.response;
  const account = auth.accountId;

  // multi-tenant: webhook por-account (ver /api/calendly/webhook/[account]), en el host
  // del negocio. Antes salía de APP_URL, una sola para todo el pool.
  const webhookPath = `/api/calendly/webhook/${account}`;
  const webhookUrl = await accountUrlById(account, webhookPath);
  try {
    const me = (await calendly(token, "/users/me")) as {
      resource: { uri: string; email: string; current_organization: string };
    };
    const user = me.resource;

    // suscripciones previas a nuestra URL -> fuera (reconexión idempotente)
    const list = async (scope: "organization" | "user") => {
      const qs =
        `organization=${encodeURIComponent(user.current_organization)}` +
        `&scope=${scope}` +
        (scope === "user" ? `&user=${encodeURIComponent(user.uri)}` : "") +
        "&count=100";
      const res = (await calendly(token, `/webhook_subscriptions?${qs}`).catch(
        () => null
      )) as { collection?: { uri: string; callback_url: string }[] } | null;
      return res?.collection ?? [];
    };
    const existing = new Map(
      [...(await list("organization")), ...(await list("user"))].map((s) => [
        s.uri,
        s,
      ])
    );
    // por la ruta y no por la URL entera: así también se van las que se crearon con
    // otro host (APP_URL) antes de pasar a accountUrl
    for (const sub of existing.values()) {
      if (sameWebhook(sub.callback_url, webhookPath)) {
        await calendly(token, sub.uri, { method: "DELETE" }).catch(() => null);
      }
    }

    const signingKey = randomBytes(32).toString("hex");
    const create = (scope: "organization" | "user") =>
      calendly(token, "/webhook_subscriptions", {
        method: "POST",
        body: JSON.stringify({
          url: webhookUrl,
          events: ["invitee.created", "invitee.canceled"],
          organization: user.current_organization,
          scope,
          ...(scope === "user" ? { user: user.uri } : {}),
          signing_key: signingKey,
        }),
      });

    // ámbito organización (planes de pago); si el plan no lo permite, usuario
    let scope: "organization" | "user" = "organization";
    try {
      await create("organization");
    } catch (e) {
      if ((e as CalendlyError).status === 403) {
        scope = "user";
        await create("user");
      } else {
        throw e;
      }
    }

    const { error } = await adminClient().from("calendly_settings").upsert(
      {
        account_id: account,
        signing_key: signingKey,
        organization: user.current_organization,
        connected_email: user.email,
      },
      { onConflict: "account_id" }
    );
    if (error) return NextResponse.json({ error: "db" }, { status: 500 });

    return NextResponse.json({ ok: true, email: user.email, scope });
  } catch (e) {
    const status = (e as CalendlyError).status;
    return NextResponse.json(
      { error: status === 401 ? "token" : "calendly" },
      { status: 400 }
    );
  }
}
