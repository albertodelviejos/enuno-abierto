// URL pública de un negocio (A9 de la auditoría de diciembre de 2026).
//
// Antes había tres formas de construir la URL base de los enlaces que salen de la app:
// fijas a https://enuno.vercel.app (correos de reservas), process.env.APP_URL (una sola
// para todo el pool: el enlace de pago de cualquier coach salía con el mismo host) y
// lo que dijera la petición (window.location.origin, request.url, la cabecera Host).
// Todo enlace pensado para una persona —correos, enlaces que el coach copia y manda al
// cliente, el acceso de un miembro del equipo, la URL de un webhook que se pega en otro
// servicio— sale ahora de aquí, con el host del negocio dueño del dato.
//
// Se resuelve igual que account_by_host() en SQL (la usan branding.ts y la landing),
// pero al revés: dominio propio si lo tiene y, si no, <slug>.enuno.app.
//
// Lo que NO pasa por aquí: los redirects de login (location.origin en /login,
// /auth/callback) y del OAuth de Google. Las cookies de sesión son del host en el que
// se está, así que tienen que volver a ese mismo host.
//
// Puro, sin Next ni Supabase: lo prueba scripts/test-account-url.mjs. Para leer el
// negocio de la base, src/lib/account-url-server.ts.

export const PLATFORM_DOMAIN = "enuno.app";

// enuno.app es el dominio comercial y la cuenta de la plataforma («EnUno»). Es también
// el último recurso si un negocio no tiene ni dominio ni slug válidos: el enlace sigue
// funcionando (los datos salen de la sesión, no del host), solo que sin su marca.
export const SITE_URL = `https://${PLATFORM_DOMAIN}`;

export type AccountHost = {
  slug?: string | null;
  custom_domain?: string | null;
};

// Un label DNS: minúsculas, dígitos y guiones interiores (lo mismo que exige
// provision-account.sh al slug).
const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const SLUG_RE = new RegExp(`^${LABEL}$`);
const DOMAIN_RE = new RegExp(`^(?:${LABEL}\\.)+[a-z]{2,63}$`);

// Solo valores con forma de host: un custom_domain con «/», «@», comillas o espacios
// no debe acabar dentro de un href ni redirigir a otro sitio.
function validDomain(value: string | null | undefined): string | null {
  const d = value?.trim().toLowerCase().replace(/\.$/, "");
  return d && d.length <= 253 && DOMAIN_RE.test(d) ? d : null;
}

function validSlug(value: string | null | undefined): string | null {
  const s = value?.trim().toLowerCase();
  return s && SLUG_RE.test(s) ? s : null;
}

// Origen (esquema y host, sin barra final) del negocio.
export function accountOrigin(account: AccountHost | null | undefined): string {
  const domain = validDomain(account?.custom_domain);
  if (domain) return `https://${domain}`;
  const slug = validSlug(account?.slug);
  if (slug) return `https://${slug}.${PLATFORM_DOMAIN}`;
  return SITE_URL;
}

// Para quien manda a muchos negocios a la vez (crons): origen de cada negocio a partir de
// sus filas de accounts. Un id que no está (o filas que no se pudieron leer) cae a
// SITE_URL: el enlace sigue funcionando, sin la marca del negocio.
export function originLookup(
  rows: ReadonlyArray<AccountHost & { id: string }> | null | undefined
): (accountId: string | null | undefined) => string {
  const byId = new Map((rows ?? []).map((r) => [r.id, accountOrigin(r)]));
  return (accountId) => (accountId && byId.get(accountId)) || SITE_URL;
}

// URL absoluta de `path` en el host del negocio. `path` es una ruta de la app
// ("/app/reservas", "/pago/<id>", "/auth/confirm?…"): tiene que empezar por una sola
// barra, para que nunca pueda cambiar el host.
export function accountUrl(account: AccountHost | null | undefined, path = "/"): string {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
    throw new Error(`accountUrl: ruta no válida (${path})`);
  }
  return `${accountOrigin(account)}${path}`;
}
