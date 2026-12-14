import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/supabase/must";
import { addDays, localDate } from "@/lib/dates";
import type {
  GroupSession,
  Program,
} from "@/lib/types";
import { GroupSessionsManager } from "@/components/group-sessions-manager";
import { SessionPacksManager } from "@/components/session-packs-manager";
import { Clock } from "lucide-react";


// RSV-02/04/05: panel de reservas — crear sesiones grupales, gestionar
// asistentes y lista de espera, bonos y métricas de asistencia/ocupación.
export default async function ReservasPage() {
  const supabase = await createClient();

  const now = new Date();
  const to = localDate(now);
  const from = addDays(to, -30);
  const listFrom = new Date(now.getTime() - 14 * 86_400_000).toISOString();

  const [
    sessionsResult,
    countsResult,
    teamResult,
    programsResult,
    clientsResult,
    packsResult,
    usesResult,
    settingsResult,
    metricsResult,
  ] = await Promise.all([
    supabase
      .from("group_sessions")
      .select("*")
      .gte("starts_at", listFrom)
      .order("starts_at"),
    supabase.rpc("session_booked_counts", { p_from: listFrom }),
    supabase.from("profiles").select("*").eq("active", true).order("full_name"),
    supabase.from("programs").select("*").order("name"),
    supabase
      .from("clients")
      .select("id, full_name")
      .eq("status", "activo")
      .is("archived_at", null)
      .order("full_name"),
    supabase
      .from("session_packs")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase.from("pack_uses").select("*"),
    supabase.from("booking_settings").select("*").maybeSingle(),
    supabase.rpc("group_booking_metrics", { p_from: from, p_to: to }),
  ]);
  // Plazas ocupadas, bonos gastados y ajustes de reserva: leídos como vacíos por un
  // fallo, la página diría que hay sitio, que un bono está entero o enseñaría los
  // ajustes por defecto para guardarlos encima. Si falla algo, error.tsx.
  const sessions = must(sessionsResult, "reservas group_sessions");
  const counts = must(countsResult, "reservas session_booked_counts");
  const team = must(teamResult, "reservas profiles");
  const programs = must(programsResult, "reservas programs");
  const clients = must(clientsResult, "reservas clients");
  const packs = must(packsResult, "reservas session_packs");
  const uses = must(usesResult, "reservas pack_uses");
  const settings = must(settingsResult, "reservas booking_settings");
  const metrics = must(metricsResult, "reservas group_booking_metrics");

  const clientRefs = clients;
  const coaches = team.filter(
    (p) => p.role === "coach" || p.role === "admin"
  );
  const m = metrics as {
    sesiones: number;
    reservas: number;
    ocupacion_pct: number | null;
    asistencia_pct: number | null;
    por_franja: { franja: string; sesiones: number; ocupacion_pct: number }[];
  } | null;

  return (
    <div className="max-w-3xl space-y-10">
      <h1 className="text-xl font-semibold">Reservas</h1>

      {m && m.sesiones > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-medium">Últimos 30 días</h2>
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="rounded-full border border-border  px-3 py-1">
              {m.sesiones} sesiones · {m.reservas} reservas
            </span>
            <span className="rounded-full border border-border  px-3 py-1">
              Ocupación media: <b>{m.ocupacion_pct ?? "—"} %</b>
            </span>
            <span className="rounded-full border border-border  px-3 py-1">
              Asistencia: <b>{m.asistencia_pct ?? "—"} %</b>
            </span>
          </div>
          {(m.por_franja ?? []).length > 0 && (
            <div className="flex flex-wrap gap-2 text-xs opacity-80">
              {m.por_franja.map((f) => (
                <span
                  key={f.franja}
                  className="rounded-full border border-border  px-2.5 py-1"
                >
                  <Clock className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> {f.franja}: {f.ocupacion_pct} % ({f.sesiones} ses.)
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      <GroupSessionsManager
        sessions={sessions as GroupSession[]}
        counts={counts}
        coaches={coaches}
        programs={programs as Program[]}
        clients={clientRefs}
        settings={settings}
        nowMs={now.getTime()}
      />

      <SessionPacksManager
        packs={packs}
        uses={uses}
        clients={clientRefs}
      />
    </div>
  );
}
