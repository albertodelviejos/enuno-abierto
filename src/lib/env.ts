import "server-only";
import { requiredEnv } from "./env-public";

// Variables de entorno: qué hay, para qué sirve cada una y qué se rompe si falta.
//
// Hay tres sitios que se tienen que mantener a la par, y scripts/test-env.mjs comprueba
// que lo están: este catálogo, .env.example (solo nombres, nunca valores) y las
// lecturas de `process.env` del código. Una variable nueva se añade en los tres.
//
// - Obligatoria: sin ella se rompe un flujo central para todos los negocios. Si falta,
//   register() (src/instrumentation.ts) escribe una línea JSON de error al arrancar,
//   sin tumbar el servidor: lo que no depende de ella sigue funcionando.
// - Opcional: apaga una función concreta; el código comprueba si está.
//
// Acceso tipado: `publicEnv` (src/lib/env-public.ts, también en el navegador) y
// `serverEnv` (aquí, solo servidor). Las obligatorias —y las opcionales leídas en un
// punto donde ya no se puede seguir sin ellas— lanzan MissingEnvError con el nombre,
// en vez de pasar `undefined` a Supabase o a Google y fallar con un error opaco.
//
// "server-only": importarlo desde un componente de cliente rompe el build. Desde el
// navegador, una variable sin NEXT_PUBLIC_ siempre es undefined.

export { MissingEnvError, publicEnv } from "./env-public";

export type EnvVar = {
  name: string;
  required: boolean;
  purpose: string;
  breaks: string;
};

export const ENV_VARS: readonly EnvVar[] = [
  // --- Obligatorias ------------------------------------------------------------------
  {
    name: "NEXT_PUBLIC_SUPABASE_URL",
    required: true,
    purpose: "URL del proyecto de Supabase (pública, va al navegador).",
    breaks: "todo: proxy, login, panel y app de cliente responden 500",
  },
  {
    name: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    required: true,
    purpose: "Clave anon de Supabase (pública, la RLS decide qué ve cada uno).",
    breaks: "todo: proxy, login, panel y app de cliente responden 500",
  },
  {
    name: "SUPABASE_SERVICE_ROLE_KEY",
    required: true,
    purpose:
      "Clave service role: se salta la RLS. Solo servidor (lib/supabase/admin.ts). También firma el token anti-abuso de la reserva pública.",
    breaks:
      "webhooks de Stripe y Calendly, crons, reserva pública, onboarding, formularios /f/, alta y acceso del equipo, suplantación, Google Calendar, marca por host y /api/health",
  },
  {
    name: "APP_URL",
    required: true,
    purpose:
      "URL base de la plataforma (https://enuno.app) para enlaces que salen fuera: pagos, webhook de Calendly, vuelta de Google.",
    breaks:
      "enlaces de pago de Stripe, conexión de Calendly; la vuelta de Google cae a http://localhost:3000",
  },
  {
    name: "CRON_SECRET",
    required: true,
    purpose: "Secreto con el que Vercel Cron llama a /api/cron/* (Bearer).",
    breaks:
      "los 5 crons responden 503 (recordatorios, riesgo, logros, mensajes programados, avisos de sesiones) y /api/health no da detalle",
  },
  {
    name: "RESEND_API_KEY",
    required: true,
    purpose: "Clave de Resend para enviar correos.",
    breaks:
      "no sale ningún correo: alta y enlace de acceso del equipo, recordatorios, avisos de sesiones y de reservas",
  },
  // --- Opcionales --------------------------------------------------------------------
  {
    name: "ANTHROPIC_API_KEY",
    required: false,
    purpose: "Clave de Anthropic para la IA (fichas, WOD adaptado, Nutri AI).",
    breaks: "la IA responde 503 no_api_key",
  },
  {
    name: "GOOGLE_CLIENT_ID",
    required: false,
    purpose: "OAuth de Google Calendar (las tres GOOGLE_* van juntas).",
    breaks:
      "no se puede conectar Google Calendar en Ajustes: la agenda no filtra por el calendario ni crea el Meet",
  },
  {
    name: "GOOGLE_CLIENT_SECRET",
    required: false,
    purpose: "OAuth de Google Calendar (las tres GOOGLE_* van juntas).",
    breaks: "ídem GOOGLE_CLIENT_ID; además no se renuevan los tokens ya conectados",
  },
  {
    name: "GOOGLE_REDIRECT_URI",
    required: false,
    purpose:
      "URL de vuelta registrada en Google: <APP_URL>/api/google/callback (las tres GOOGLE_* van juntas).",
    breaks: "ídem GOOGLE_CLIENT_ID",
  },
  {
    name: "STRIPE_WEBHOOK_SECRET",
    required: false,
    purpose:
      "Secreto de firma del webhook ANTIGUO /api/stripe/webhook (va con STRIPE_LEGACY_ACCOUNT_ID). Los webhooks por negocio usan el secreto de cada negocio.",
    breaks: "el webhook antiguo responde 503",
  },
  {
    name: "STRIPE_LEGACY_ACCOUNT_ID",
    required: false,
    purpose: "Negocio al que se aplican los eventos del webhook antiguo de Stripe.",
    breaks: "el webhook antiguo responde 503",
  },
  {
    name: "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
    required: false,
    purpose: "Clave pública VAPID de las notificaciones push web (va con VAPID_PRIVATE_KEY).",
    breaks: "no se ofrece activar notificaciones ni se envían push",
  },
  {
    name: "VAPID_PRIVATE_KEY",
    required: false,
    purpose: "Clave privada VAPID de las notificaciones push web.",
    breaks: "no se envían push",
  },
  {
    name: "VAPID_SUBJECT",
    required: false,
    purpose: "Contacto VAPID (mailto:…). Por defecto, mailto:enuno@entellya.com.",
    breaks: "nada: se usa el valor por defecto",
  },
  {
    name: "TURNSTILE_SECRET_KEY",
    required: false,
    purpose: "Captcha de Cloudflare Turnstile en la reserva pública (va con la site key).",
    breaks: "la reserva pública no pide captcha; quedan los límites por IP y email",
  },
  {
    name: "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
    required: false,
    purpose: "Site key de Turnstile (pública) para pintar el captcha.",
    breaks: "no se pinta el captcha",
  },
  {
    name: "NEXT_PUBLIC_META_PIXEL_ID",
    required: false,
    purpose: "Píxel de Meta en la landing de enuno.app.",
    breaks: "no se carga el píxel (GA4 sigue)",
  },
  {
    name: "OPS_INSTANCES",
    required: false,
    purpose: "JSON con las instancias que ve la consola /ops (modelo antiguo, va con OPS_ADMIN_EMAIL).",
    breaks: "/ops y /api/ops/access responden 404",
  },
  {
    name: "OPS_ADMIN_EMAIL",
    required: false,
    purpose: "Email del único admin que puede abrir /ops.",
    breaks: "/ops y /api/ops/access responden 404",
  },
];

// Las obligatorias que faltan. `source` es process.env salvo en los tests.
export function missingRequiredEnv(
  source: Record<string, string | undefined> = process.env
): EnvVar[] {
  return ENV_VARS.filter((v) => v.required && !source[v.name]);
}

// Una línea JSON por obligatoria que falte, con el mismo formato que onRequestError
// (src/instrumentation.ts) para poder filtrarlas en los logs. Nunca lanza: el arranque
// sigue y lo que no dependa de la variable funciona.
export function reportMissingEnv(
  source: Record<string, string | undefined> = process.env,
  log: (line: string) => void = console.error
): string[] {
  const missing = missingRequiredEnv(source);
  for (const v of missing) {
    log(
      JSON.stringify({
        level: "error",
        msg: "env_missing",
        variable: v.name,
        breaks: v.breaks,
      })
    );
  }
  return missing.map((v) => v.name);
}

// Variables solo de servidor, tipadas. Getters: se leen al usarlas, no al importar el
// módulo (el build de CI se hace sin ellas).
export const serverEnv = {
  get supabaseServiceRoleKey(): string {
    return requiredEnv("SUPABASE_SERVICE_ROLE_KEY", process.env.SUPABASE_SERVICE_ROLE_KEY);
  },
  get appUrl(): string {
    return requiredEnv("APP_URL", process.env.APP_URL);
  },
  // Opcionales, pero leídas en un punto (OAuth de Google) donde sin ellas no hay nada
  // que hacer: lanzan con el nombre en vez de mandar `client_id=undefined` a Google.
  get googleClientId(): string {
    return requiredEnv("GOOGLE_CLIENT_ID", process.env.GOOGLE_CLIENT_ID);
  },
  get googleClientSecret(): string {
    return requiredEnv("GOOGLE_CLIENT_SECRET", process.env.GOOGLE_CLIENT_SECRET);
  },
  get googleRedirectUri(): string {
    return requiredEnv("GOOGLE_REDIRECT_URI", process.env.GOOGLE_REDIRECT_URI);
  },
  // Para renovar el token desde la reserva pública, que no puede fallar por esto: null
  // si falta alguna, y Google Calendar se trata como no conectado.
  get googleRefresh(): { clientId: string; clientSecret: string } | null {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    return clientId && clientSecret ? { clientId, clientSecret } : null;
  },
};
