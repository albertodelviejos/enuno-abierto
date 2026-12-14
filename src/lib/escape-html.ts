// Datos de usuario dentro de correos (P3 de la auditoría de diciembre de 2026).
//
// Nombres, títulos de sesión, lugares y notas los escribe gente de fuera del negocio
// (el propio cliente, un lead) o un miembro del equipo. Metidos tal cual en el HTML de
// un correo que sale con la marca del coach, sirven para colar enlaces o formularios de
// phishing. Toda interpolación en un cuerpo HTML pasa por escapeHtml(); un enlace, por
// httpUrl() antes. El asunto no es HTML: va por emailSubject().
//
// Funciones puras, sin Next ni Supabase: las usa el servidor y las prueba
// scripts/test-escape-html.mjs.

const HTML_ESCAPES: Record<string, string> = {
  "&": "&#38;",
  "<": "&#60;",
  ">": "&#62;",
  '"': "&#34;",
  "'": "&#39;",
};

// Texto -> HTML seguro, tanto entre etiquetas como dentro de un atributo entre comillas.
// Acepta cualquier cosa porque lo que llega de la base no siempre es lo que dice el tipo.
export function escapeHtml(value: unknown): string {
  if (value == null) return "";
  return String(value).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

// El asunto lo pinta el cliente de correo como texto: escaparlo a entidades enseñaría
// «&#38;» al destinatario. Lo que sí hay que quitar son saltos de línea y caracteres de
// control (cabeceras plegadas, asuntos que esconden texto) y acotar la longitud.
export function emailSubject(value: unknown, max = 200): string {
  if (value == null) return "";
  const clean = String(value)
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

// Solo http(s) puede ir en un href: un «javascript:» o «data:» guardado como enlace de
// Meet no debe llegar a un correo. Devuelve la URL normalizada (sin escapar) o null.
export function httpUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}
