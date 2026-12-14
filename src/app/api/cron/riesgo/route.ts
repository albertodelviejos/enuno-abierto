import { adminClient } from "@/lib/supabase/admin";
import { NextResponse, type NextRequest } from "next/server";
import { isCronRequest } from "@/lib/cron";
import { cronResponse } from "@/lib/cron-response";

// RET-01: semáforo diario. evaluate_client_risk() recalcula los tres ejes de
// todos los clientes activos (adherencia, objetivos y satisfacción), deja el
// color en clients.health_level y devuelve solo los que PASAN A ROJO en esta
// pasada; aquí se avisa a admin + coach del cliente una única vez.
// Lo comercial (impago, fin de plan) va aparte en commercial_flags y no
// notifica por aquí. Diario tras los recordatorios ("30 5 * * *", en vercel.json).

// Una RPC de conjunto y dos lecturas; el margen es por si la base tarda con muchos clientes.
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!isCronRequest(request)) {
    return cronResponse("riesgo", { error: "auth" }, 401);
  }
  const admin = adminClient();

  const { data, error } = await admin.rpc("evaluate_client_risk");
  if (error) {
    return cronResponse("riesgo", { error: error.message }, 500);
  }
  const flagged =
    data ?? [];

  if (flagged.length) {
    // Con service role no hay sesión: el trigger no puede deducir el negocio y
    // account_id es NOT NULL. Se saca de la ficha y se avisa SOLO al equipo de ese
    // negocio (antes se cogían los admins de toda la plataforma).
    const { data: owners, error: ownersError } = await admin
      .from("clients")
      .select("id, account_id")
      .in("id", flagged.map((f) => f.client_id));
    if (ownersError) {
      return cronResponse("riesgo", { error: ownersError.message }, 500);
    }
    const accountOf = new Map(
      (owners ?? []).map((c) => [c.id, c.account_id])
    );
    const accounts = [...new Set(accountOf.values())];
    if (!accounts.length) return NextResponse.json({ flagged: flagged.length });
    const { data: team, error: teamError } = await admin
      .from("profiles")
      .select("id, role, account_id")
      .in("role", ["admin", "coach"])
      .in("account_id", accounts);
    if (teamError) {
      return cronResponse("riesgo", { error: teamError.message }, 500);
    }
    const rows = flagged.flatMap((f) => {
      const accountId = accountOf.get(f.client_id);
      if (!accountId) return [];
      return (team ?? [])
        .filter(
          (t) =>
            t.account_id === accountId &&
            (t.role === "admin" || t.id === f.coach_id)
        )
        .map((t) => ({
          account_id: accountId,
          user_id: t.id,
          title: "Cliente en rojo 🔴",
          body: `${f.client_name}: ${f.reasons.join(" · ")}`,
          link: `/clientes/${f.client_id}`,
        }));
    });
    if (rows.length) {
      // El semáforo ya quedó en rojo: si esto falla, mañana no se repetiría el aviso.
      // Por eso se devuelve 500 en vez de dar la pasada por buena en silencio.
      const { error: notifyError } = await admin.from("notifications").insert(rows);
      if (notifyError) {
        return cronResponse("riesgo", { error: notifyError.message }, 500);
      }
    }
  }

  return NextResponse.json({ flagged: flagged.length });
}
