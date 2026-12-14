// Guardas para lo que llega de fuera: cuerpos JSON de las rutas API y parámetros de
// la URL. Sin dependencias (no hay zod en el proyecto y no se añade): funciones
// pequeñas que comprueban tipo, longitud, UUID y enums y estrechan el tipo. Quien
// llama decide qué responder; en las rutas, un 400.
//
// Funciones puras, sin Next ni Supabase, para poder usarlas en servidor, en
// cliente y en los harnesses de scripts/test-*.mjs.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

// `null` o `undefined` valen; si hay algo, tiene que ser un UUID.
export function isOptionalUuid(value: unknown): value is string | null | undefined {
  return value == null || isUuid(value);
}

export function isOneOf<const T extends string>(
  values: readonly T[],
  value: unknown
): value is T {
  return typeof value === "string" && (values as readonly string[]).includes(value);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Texto de longitud acotada (en caracteres, sin recortar espacios).
export function isText(value: unknown, max: number, min = 0): value is string {
  return typeof value === "string" && value.length >= min && value.length <= max;
}

// Igual, pero ausente también vale.
export function isOptionalText(
  value: unknown,
  max: number
): value is string | null | undefined {
  return value == null || isText(value, max);
}

export function isInt(value: unknown, min: number, max: number): value is number {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
}

export function isNumberIn(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === "number" && Number.isFinite(value) && value >= min && value <= max
  );
}

export function isStringArray(value: unknown, maxItems: number, maxLength: number): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= maxItems &&
    value.every((v) => isText(v, maxLength))
  );
}

// El cuerpo de la petición como objeto JSON, o null si no es JSON o no es un objeto
// (un array, un número, `null`…). Así ninguna ruta hace `as {…}` sobre lo que mande
// el cliente: lee campos de un Record<string, unknown> y los valida uno a uno.
export async function readJsonObject(
  request: Request
): Promise<Record<string, unknown> | null> {
  const body: unknown = await request.json().catch(() => null);
  return isRecord(body) ? body : null;
}
