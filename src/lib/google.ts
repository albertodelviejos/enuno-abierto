// Cliente mínimo de Google OAuth + Calendar con fetch (sin dependencia googleapis)
import { randomBytes, timingSafeEqual } from "node:crypto";
import { adminClient } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/env";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.freebusy",
  "openid",
  "email",
].join(" ");

export function googleAuthUrl(state: string) {
  const params = new URLSearchParams({
    client_id: serverEnv.googleClientId,
    redirect_uri: serverEnv.googleRedirectUri,
    response_type: "code",
    scope: SCOPES,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `${AUTH_URL}?${params}`;
}

// state de OAuth: un nonce que va a Google y vuelve en el callback, y una copia
// en una cookie httpOnly de este navegador. Solo si coinciden —y la cookie es del
// mismo usuario que tiene la sesión— el código que llega es la respuesta al
// «Conectar» que se pulsó aquí, y no uno sacado de otro flujo.
export const GOOGLE_STATE_COOKIE = "google_oauth_state";
// la cookie solo viaja al callback, que es el único que la lee
export const GOOGLE_STATE_PATH = "/api/google/callback";
export const GOOGLE_STATE_TTL_S = 10 * 60;

export function newOAuthState(userId: string, now = Date.now()) {
  const nonce = randomBytes(32).toString("base64url");
  return { state: nonce, cookie: `${nonce}.${userId}.${now}` };
}

export function checkOAuthState(
  cookie: string | undefined,
  state: string | null,
  userId: string,
  now = Date.now()
) {
  if (!cookie || !state) return false;
  const [nonce, uid, issuedAt, ...rest] = cookie.split(".");
  if (rest.length || !nonce || uid !== userId) return false;
  // Max-Age ya la caduca en el navegador; esto cubre una cookie que siga ahí igualmente
  const age = now - Number(issuedAt);
  if (!Number.isFinite(age) || age < 0 || age > GOOGLE_STATE_TTL_S * 1000) {
    return false;
  }
  const a = Buffer.from(nonce);
  const b = Buffer.from(state);
  return a.length === b.length && timingSafeEqual(a, b);
}

// La conexión solo arranca con un POST hecho desde una página de este mismo host.
// Origin y Sec-Fetch-Site los pone el navegador y otra web no puede falsearlos;
// sin esto, un enlace (o el `next` de un magic link) bastaba para lanzarla.
export function isSameOriginPost(headers: Headers) {
  const site = headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = headers.get("origin");
  if (!origin || origin === "null") return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  // mismo criterio que Next con las Server Actions: vale x-forwarded-host o host
  const forwarded = headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  return originHost === forwarded || originHost === headers.get("host");
}

export async function exchangeCode(code: string) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: serverEnv.googleClientId,
      client_secret: serverEnv.googleClientSecret,
      redirect_uri: serverEnv.googleRedirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new Error(`Token exchange failed: ${await res.text()}`);
  return res.json() as Promise<{
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    id_token?: string;
  }>;
}

export async function getAccessToken(userId: string): Promise<string | null> {
  const supabase = adminClient();
  // Sin fila = Google sin conectar. Un fallo de la base se trata igual (la agenda no se
  // filtra por Google, como cuando Google no responde), pero se registra.
  const { data: row, error } = await supabase
    .from("google_tokens")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) console.error("google_tokens", error.message);
  if (!row) return null;

  if (new Date(row.expires_at).getTime() > Date.now() + 60_000) {
    return row.access_token;
  }

  // Sin las GOOGLE_* no se puede renovar: igual que si Google no respondiera (antes se
  // mandaba client_id=undefined y Google contestaba 400)
  const oauth = serverEnv.googleRefresh;
  if (!oauth) return null;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: row.refresh_token,
      client_id: oauth.clientId,
      client_secret: oauth.clientSecret,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    access_token: string;
    expires_in: number;
  };
  // el token nuevo vale igual aunque no se guarde: la próxima vez se vuelve a refrescar
  const { error: saveError } = await supabase
    .from("google_tokens")
    .update({
      access_token: json.access_token,
      expires_at: new Date(Date.now() + json.expires_in * 1000).toISOString(),
    })
    .eq("user_id", userId);
  if (saveError) console.error("google_tokens refresh", saveError.message);
  return json.access_token;
}

// Huecos ocupados del calendario del usuario entre dos fechas
export async function busyRanges(
  userId: string,
  from: string,
  to: string
): Promise<{ start: string; end: string }[]> {
  const token = await getAccessToken(userId);
  if (!token) return []; // sin conexión de Google no filtramos nada
  const res = await fetch(
    "https://www.googleapis.com/calendar/v3/freeBusy",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        timeMin: from,
        timeMax: to,
        items: [{ id: "primary" }],
      }),
    }
  );
  if (!res.ok) return [];
  const json = await res.json();
  return json.calendars?.primary?.busy ?? [];
}

// Crea el evento con Google Meet e invita al lead; devuelve el enlace de Meet
export async function createMeetEvent(
  userId: string,
  opts: {
    summary: string;
    description?: string;
    start: string;
    end: string;
    attendeeEmail?: string;
  }
): Promise<{ meetLink: string; eventId: string } | null> {
  const token = await getAccessToken(userId);
  if (!token) return null;
  const res = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary: opts.summary,
        description: opts.description ?? "",
        start: { dateTime: opts.start },
        end: { dateTime: opts.end },
        attendees: opts.attendeeEmail ? [{ email: opts.attendeeEmail }] : [],
        conferenceData: {
          createRequest: {
            requestId: crypto.randomUUID(),
            conferenceSolutionKey: { type: "hangoutsMeet" },
          },
        },
      }),
    }
  );
  if (!res.ok) return null;
  const json = await res.json();
  return { meetLink: json.hangoutLink ?? "", eventId: json.id };
}
