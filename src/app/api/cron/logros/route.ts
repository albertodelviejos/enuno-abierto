import { adminClient } from "@/lib/supabase/admin";
import { NextResponse, type NextRequest } from "next/server";
import { isCronRequest } from "@/lib/cron";
import { cronResponse } from "@/lib/cron-response";

// RET-04: desbloqueo diario de logros. evaluate_achievements() cruza
// entrenos completados, rachas semanales, check-ins y asistencia a sesiones
// grupales de forma set-based e idempotente (on conflict do nothing).
// Diario tras el cron de riesgo ("45 5 * * *", en vercel.json).

// Una sola RPC de conjunto; el margen es por si la base tarda con muchos clientes.
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!isCronRequest(request)) {
    return cronResponse("logros", { error: "auth" }, 401);
  }
  const admin = adminClient();

  const { data, error } = await admin.rpc("evaluate_achievements");
  if (error) {
    return cronResponse("logros", { error: error.message }, 500);
  }

  return NextResponse.json({ unlocked: Number(data ?? 0) });
}
