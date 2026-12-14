import { NextResponse, type NextRequest } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { isCronRequest } from "@/lib/cron";
import { SCHEMA_EXPECTED, schemaOk, schemaState } from "@/lib/schema-expected";

// ¿La base tiene ya las migraciones que necesita este despliegue? (auditoría A4)
//
// Compara public.schema_version() —la última migración registrada en la base— con
// SCHEMA_EXPECTED —el último fichero de supabase/migrations/ con el que se construyó
// este código—. 200 si va al día o por delante; 503 si va por detrás o no responde.
// Lo llama .github/workflows/post-deploy.yml tras cada despliegue de producción.
//
// Es pública (src/proxy.ts) y sin sesión solo dice { ok }: el detalle (versiones y
// error) va solo con Authorization: Bearer <CRON_SECRET>.

// Si la base no contesta en este tiempo, mejor un 503 rápido que colgar la comprobación.
const TIMEOUT_MS = 5000;

export async function GET(request: NextRequest) {
  const detail = isCronRequest(request);

  let actual: string | null = null;
  let error: string | null = null;
  try {
    const { data, error: rpcError } = await adminClient()
      .rpc("schema_version")
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (rpcError) error = rpcError.message;
    else actual = typeof data === "string" ? data : null;
  } catch (e) {
    // sin SUPABASE_SERVICE_ROLE_KEY, red caída, timeout…
    error = e instanceof Error ? e.message : String(e);
  }

  const state = error ? "sin_respuesta" : schemaState(actual);
  const ok = state !== "sin_respuesta" && schemaOk(state);

  const body = detail
    ? { ok, state, expected: SCHEMA_EXPECTED, actual, error }
    : { ok };
  return NextResponse.json(body, {
    status: ok ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
