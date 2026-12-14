// Versión de esquema que necesita este código: la del ÚLTIMO fichero de
// supabase/migrations/ (el prefijo numérico del nombre).
//
// Al añadir una migración, sube este número en el mismo commit. Si no, falla
// scripts/test-schema-expected.mjs (CI). /api/health lo compara con
// public.schema_version() de la base y responde 503 si la base va por detrás: así
// un despliegue que necesita una migración sin aplicar se ve nada más salir.
// Ver docs/MIGRACIONES.md.
export const SCHEMA_EXPECTED = "20261214170000";

// al_dia y por_delante están bien: una base por delante es lo normal mientras una
// migración ya aplicada espera a que se despliegue la web que la usa.
export type SchemaState = "al_dia" | "por_delante" | "por_detras" | "desconocida";

export function schemaState(
  actual: string | null | undefined,
  expected: string = SCHEMA_EXPECTED
): SchemaState {
  if (!actual || !/^\d+$/.test(actual) || !/^\d+$/.test(expected)) {
    return "desconocida";
  }
  // Como número: '20261214000200' > '9' aunque como texto salga al revés.
  const a = BigInt(actual);
  const e = BigInt(expected);
  if (a === e) return "al_dia";
  return a > e ? "por_delante" : "por_detras";
}

export function schemaOk(state: SchemaState): boolean {
  return state === "al_dia" || state === "por_delante";
}
