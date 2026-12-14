import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// A14: toISOString() es UTC. Recortarlo da el día de Greenwich, que en Madrid
// sigue siendo ayer hasta la 1:00 o las 2:00. Los días salen de src/lib/dates.ts.
const DATE_RULES = [
  {
    selector:
      "CallExpression[callee.property.name=/^(slice|substring|substr)$/][callee.object.type='CallExpression'][callee.object.callee.property.name='toISOString']",
    message:
      "toISOString() está en UTC: recortado da el día (o la hora) de Greenwich, no el de Madrid. Usa src/lib/dates.ts: localToday(), localDate(instante), localDateTime(instante), addDays(día, n).",
  },
  {
    selector:
      "MemberExpression[computed=true][property.value=0][object.type='CallExpression'][object.callee.property.name='split'][object.arguments.0.value='T']",
    message:
      "Partir un instante ISO por la «T» da el día en la zona en que venga escrito (UTC si es toISOString() o un timestamptz de Supabase). Usa localDate(instante) de src/lib/dates.ts.",
  },
];

// A7: el cliente con service role (src/lib/supabase/admin.ts) se salta la RLS. Con él,
// que un negocio no vea los datos de otro depende de que cada consulta filtre a mano por
// account_id. Solo lo importan estos ficheros, cada uno con su porqué. Uno nuevo se añade
// aquí a propósito, con el suyo; si basta la sesión del usuario, usa createClient() de
// @/lib/supabase/server. Los `import type` no cuentan (no crean el cliente): por eso no
// están agenda/proteccion.ts, onboarding/enlace.ts ni billing/supabase-store.ts, que
// reciben uno ya creado. scripts/test-service-role.mjs comprueba que ninguno sobra.
export const SERVICE_ROLE_FILES = {
  // Sin sesión de usuario: crons de Vercel (CRON_SECRET) que recorren todos los negocios
  "src/app/api/cron/logros/route.ts": "cron sin sesión: logros de todos los negocios",
  "src/app/api/cron/mensajes/route.ts": "cron sin sesión: mensajes programados de los programas",
  "src/app/api/cron/recordatorios/route.ts": "cron sin sesión: recordatorio diario a los clientes",
  "src/app/api/cron/riesgo/route.ts": "cron sin sesión: riesgo de abandono y avisos al equipo",
  "src/app/api/cron/sesiones/route.ts": "cron sin sesión: recordatorio de sesiones grupales",
  // Sin sesión de usuario: webhooks de terceros (firmados) y su pegamento
  "src/app/api/stripe/webhook/[account]/route.ts": "webhook de Stripe, sin sesión (firma)",
  "src/lib/billing/http.ts": "pegamento del webhook de Stripe con la base, sin sesión",
  "src/app/api/calendly/webhook/[account]/route.ts":
    "webhook de Calendly, sin sesión (firma): citas, leads y avisos",
  // Sin sesión de usuario: flujos públicos (visitante, enlace con token)
  "src/app/api/agenda/book/route.ts": "reserva pública: hueco, lead y aviso al equipo",
  "src/app/api/agenda/slots/route.ts": "agenda pública: huecos libres del negocio",
  "src/lib/google.ts": "token de Google del coach para la agenda pública (sin su sesión)",
  "src/lib/setter.ts":
    "webhook del setter del negocio (landing_config por account_id); lo llaman la reserva pública y el webhook de Calendly",
  "src/app/f/[id]/page.tsx": "formulario público por enlace, sin sesión",
  "src/app/api/formularios/submit/route.ts": "formulario público por enlace, sin sesión",
  "src/app/onboarding/[token]/page.tsx": "onboarding público por token, sin sesión",
  "src/app/api/onboarding/submit/route.ts": "onboarding público por token, sin sesión",
  "src/app/pago/[id]/page.tsx": "página pública de pago, sin sesión",
  "src/lib/branding.ts": "marca por Host antes del login (branding_by_host)",
  "src/app/api/health/route.ts": "comprobación de salud sin sesión: que la base responde",
  "src/lib/account-url-server.ts":
    "slug y dominio de un negocio ya verificado por quien llama, para enlaces de correos y pagos (A9)",
  // Tablas solo service role: claves de terceros (account_secrets, calendly_settings)
  "src/app/(app)/ajustes/page.tsx":
    "estado de Calendly y Stripe del negocio (tablas de claves, solo service role); solo para el admin",
  "src/app/api/calendly/connect/route.ts": "guarda la clave de firma en calendly_settings",
  "src/app/api/stripe/connect/route.ts": "guarda las claves de Stripe en account_secrets",
  "src/app/api/stripe/payment-link/route.ts":
    "clave de Stripe (account_secrets) y alta del cobro; referencias resueltas en el negocio del actor",
  "src/app/api/stripe/subscription/route.ts": "clave de Stripe (account_secrets) para cancelar",
  // API de administración de Auth (auth.admin): crear usuarios, leer su email, enlaces
  "src/app/api/equipo/acceso/route.ts": "email del usuario en Auth (auth.admin.getUserById)",
  "src/app/api/equipo/crear/route.ts": "alta del usuario en Auth (auth.admin.createUser)",
  "src/app/api/equipo/impersonate/route.ts":
    "enlace de acceso (auth.admin.generateLink) y auditoría en impersonations",
  "src/lib/equipo.ts": "enlaces de acceso (auth.admin.generateLink)",
  // Datos de otros usuarios que la RLS no enseña a quien hace la petición
  "src/lib/push.ts": "suscripciones push de los destinatarios; borra las caducadas",
  "src/app/api/push/mensaje/route.ts": "destinatarios del hilo y nombre del autor, para el push",
  "src/app/api/reservas/cancelar/route.ts":
    "avisa a quien sube de la lista de espera, cuyos datos no ve el que cancela",
  "src/app/api/setter/route.ts":
    "cualquier rol avisa al setter, pero el coach no lee leads (RLS); filtra por account_id",
  "src/app/api/ia/route.ts":
    "el cliente apunta una sesión que le propone la IA: client_sessions no la inserta el cliente (import dinámico)",
  // Revisable: la RLS de google_tokens ya deja a cada uno la suya; con la sesión bastaría
  "src/app/api/google/callback/route.ts": "guarda los tokens de Google del usuario (google_tokens)",
};

// El módulo, se importe como se importe: @/lib/supabase/admin, una ruta relativa que acabe
// en supabase/admin o, desde src/lib/supabase, ./admin. En los selectores de esquery un «/»
// cierra la expresión, así que ahí va «.» en su lugar.
const ADMIN_MODULE = "(^|/)supabase/admin(\\.ts)?$";
const ADMIN_MESSAGE =
  "El cliente con service role se salta la RLS (A7). Usa createClient() de @/lib/supabase/server; si de verdad hace falta, añade el fichero a SERVICE_ROLE_FILES en eslint.config.mjs con su porqué.";
const restrictAdminImports = (extra = []) => [
  "error",
  {
    patterns: [ADMIN_MODULE, ...extra].map((regex) => ({
      regex,
      allowTypeImports: true,
      message: ADMIN_MESSAGE,
    })),
  },
];
const ADMIN_SYNTAX = [
  {
    selector: "ImportExpression[source.value=/supabase.admin(\\.ts)?$/]",
    message: ADMIN_MESSAGE,
  },
  {
    selector:
      "CallExpression[callee.name='require'][arguments.0.value=/supabase.admin(\\.ts)?$/]",
    message: ADMIN_MESSAGE,
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "no-restricted-syntax": ["error", ...DATE_RULES, ...ADMIN_SYNTAX],
      "no-restricted-imports": restrictAdminImports(),
    },
  },
  // dentro de src/lib/supabase, el cliente de servicio es ./admin
  {
    files: ["src/lib/supabase/**"],
    rules: { "no-restricted-imports": restrictAdminImports(["^\\./admin(\\.ts)?$"]) },
  },
  // A7: la lista blanca. Fuera la restricción de importar el cliente; las de fechas siguen.
  // `files` son globs: los corchetes de [account] o [id] se escapan para que sean literales.
  {
    files: Object.keys(SERVICE_ROLE_FILES).map((file) => file.replace(/[[\]()]/g, "\\$&")),
    rules: {
      "no-restricted-imports": "off",
      "no-restricted-syntax": ["error", ...DATE_RULES],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // worktrees locales de agentes (cada uno con su src, .next y node_modules)
    ".claude/**",
  ]),
]);

export default eslintConfig;
