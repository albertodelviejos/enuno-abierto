import type { EmailOtpType } from "@supabase/supabase-js";

// Validación de los parámetros de /auth/confirm. Funciones puras (sin Next ni
// Supabase) para poder probarlas con scripts/test-oauth-csrf.mjs.

// Los únicos enlaces que llegan aquí son de inicio de sesión: el acceso de equipo
// (lib/equipo.ts) y el de soporte desde /ops, ambos generateLink({ type:
// "magiclink" }). "email" es el nombre actual de ese mismo token en GoTrue
// (magiclink es su alias antiguo) y el que usa la plantilla recomendada por
// Supabase: aceptarlo no abre nada nuevo. recovery, invite, signup y
// email_change quedan fuera: un enlace ajeno de esos tipos no tiene nada que
// hacer en este navegador.
export const LINK_TYPES = ["magiclink", "email"] as const satisfies readonly EmailOtpType[];
export type LinkType = (typeof LINK_TYPES)[number];

export function linkType(raw: unknown): LinkType | null {
  if (raw === null || raw === undefined || raw === "") return "magiclink";
  return (LINK_TYPES as readonly unknown[]).includes(raw) ? (raw as LinkType) : null;
}

export const DEFAULT_NEXT = "/panel";

// `next` decide adónde va alguien recién autenticado, y quien fabrica el enlace
// lo controla. Solo se aceptan rutas de páginas de este mismo origen: nada de
// `//host` ni `\` (los navegadores los leen como otro host), nada de /api (un
// GET ahí es una acción, como arrancar la conexión con Google) y nada de /auth
// (encadenar otro enlace). Lo que no pase vuelve a /panel.
export function safeNext(raw: unknown): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 512) {
    return DEFAULT_NEXT;
  }
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return DEFAULT_NEXT;
  }
  // caracteres de control: URL los quita en silencio y "/\t/evil" acabaría en "//evil"
  if (/[\u0000-\u001f\u007f]/.test(raw)) return DEFAULT_NEXT;

  // Se resuelve contra un origen ficticio: si sale de él, no era una ruta interna.
  // Además normaliza "/x/../api" y "/%2e%2e/api" antes de comprobar el prefijo.
  const base = "https://enuno.invalid";
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    return DEFAULT_NEXT;
  }
  if (url.origin !== base) return DEFAULT_NEXT;

  // Next decodifica la ruta para enrutar: "/%61pi" llega a /api
  let path: string;
  try {
    path = decodeURIComponent(url.pathname).toLowerCase();
  } catch {
    return DEFAULT_NEXT;
  }
  if (path.includes("\\") || path.includes("//")) return DEFAULT_NEXT;
  for (const blocked of ["/api", "/auth"]) {
    if (path === blocked || path.startsWith(`${blocked}/`)) return DEFAULT_NEXT;
  }
  return `${url.pathname}${url.search}${url.hash}`;
}
