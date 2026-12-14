// Reglas del proxy (src/proxy.ts) que no dependen de Next ni de Supabase: así se
// prueban sin montar nada (scripts/test-proxy.mjs). El proxy solo puede exportar
// `proxy` y `config`, por eso viven aquí.

// Rutas que se sirven sin sesión y donde nada depende de quién es el usuario. Prefijos
// con startsWith, como siempre: "/agenda" cubre también "/agenda/confirmacion/…".
// Los logins (/login y /app/login) no están: se sirven sin sesión, pero con sesión
// mandan al panel o a la app, así que necesitan saber si la hay.
const PUBLIC_EXACT = new Set([
  "/",
  // el service worker (CHT2-06) debe servirse sin sesión: el navegador lo refresca en
  // segundo plano y un redirect a /login rompería el registro
  "/sw.js",
  // la comprobación tras el despliegue llega sin sesión; sin ella solo responde { ok }
  "/api/health",
]);
const PUBLIC_PREFIXES = [
  "/privacidad",
  "/terminos",
  // Play y App Store comprueban esta URL sin sesión, y quien quiere borrar su cuenta
  // muchas veces ya no puede entrar: detrás del login no serviría para nada.
  "/borrar-datos",
  "/agenda",
  "/api/agenda",
  "/pago",
  "/api/stripe/webhook",
  "/api/calendly/webhook",
  "/api/cron",
  "/onboarding",
  "/api/onboarding",
  "/f/",
  "/api/formularios",
  "/auth/callback",
  "/auth/confirm",
];

export function isPublicPath(path: string): boolean {
  return PUBLIC_EXACT.has(path) || PUBLIC_PREFIXES.some((p) => path.startsWith(p));
}

// --- CSRF: Origin en las escrituras a /api/* (P3 de la auditoría) -------------------------
//
// Las rutas API aceptan text/plain y formularios, así que hasta ahora la única defensa
// contra CSRF era SameSite, y todos los *.enuno.app son «same-site» entre sí: una página
// en el subdominio de un coach podía mandar un POST con la cookie de otro. Un navegador
// pone Origin en todo POST/PUT/PATCH/DELETE y otra web no puede falsearlo; si viene y no
// es este host, fuera.
//
// - Sin Origin se deja pasar: no es un navegador (curl, un servidor), y no lleva la
//   cookie de nadie.
// - Origin "null" (iframe sandbox, algunas redirecciones) sí es un navegador y no es
//   este host: fuera.
// - Cada negocio tiene su host (subdominio o dominio propio) y sus páginas llaman a la
//   API de ese mismo host, así que basta comparar con el Host de la petición. Vale
//   también x-forwarded-host, el mismo criterio que Next con las Server Actions y que
//   isSameOriginPost (src/lib/google.ts).
// - La app Flutter no llama a ninguna API de la web (solo enlaza a /borrar-datos).

const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

// Los llaman terceros desde sus servidores, sin navegador: se autentican con su firma o
// su secreto, no con la cookie. Una ruta nueva de este tipo se añade aquí.
export const ORIGIN_EXEMPT = [
  "/api/stripe/webhook", // Stripe; incluye /api/stripe/webhook/[account]
  "/api/calendly/webhook", // Calendly; incluye /api/calendly/webhook/[account]
  "/api/cron", // Vercel Cron (GET, pero no depende de eso)
];

function under(path: string, prefix: string) {
  return path === prefix || path.startsWith(`${prefix}/`);
}

// Host normalizado como lo da URL: minúsculas y sin el puerto por defecto del esquema.
function hostAs(protocol: string, raw: string | null | undefined): string | null {
  const host = raw?.split(",")[0]?.trim();
  if (!host) return null;
  try {
    return new URL(`${protocol}//${host}`).host;
  } catch {
    return null;
  }
}

export function isCrossSiteApiWrite(
  method: string,
  path: string,
  headers: Headers
): boolean {
  if (!STATE_CHANGING.has(method.toUpperCase())) return false;
  if (!under(path, "/api")) return false;
  if (ORIGIN_EXEMPT.some((p) => under(path, p))) return false;

  const origin = headers.get("origin");
  if (origin === null) return false;
  let from: URL;
  try {
    from = new URL(origin);
  } catch {
    return true; // "null" o algo que no es un origen
  }
  if (from.protocol !== "https:" && from.protocol !== "http:") return true;

  const own = [headers.get("host"), headers.get("x-forwarded-host")].map((h) =>
    hostAs(from.protocol, h)
  );
  return !own.includes(from.host);
}
