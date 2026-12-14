import { createClient } from "@/lib/supabase/server";
import { requireClient } from "@/lib/auth";
import { localToday } from "@/lib/dates";
import Link from "next/link";
import type { ClientSession, Exercise, SetLog } from "@/lib/types";
import { WorkoutPlayer } from "@/components/workout-player";
import { WodAdapter } from "@/components/wod-adapter";
import { Bot } from "lucide-react";

// Entrenamiento del día: vista lista + paso a paso con registro por serie.
// ?id= abre una sesión concreta; ?adaptar=1 mantiene el adaptador de WOD (APP-06).
export default async function MiWodPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; adaptar?: string }>;
}) {
  const { id, adaptar } = await searchParams;
  if (adaptar) return <WodAdapter />;

  // sin ficha de cliente en el negocio activo, a /app, que lo explica
  const { clientId } = await requireClient();
  const supabase = await createClient();

  const today = localToday();

  let session: ClientSession | null = null;
  if (id) {
    const { data } = await supabase
      .from("client_sessions")
      .select("*")
      .eq("id", id)
      .eq("client_id", clientId)
      .maybeSingle();
    session = data as ClientSession | null;
  }
  if (!session) {
    const { data } = await supabase
      .from("client_sessions")
      .select("*")
      .eq("client_id", clientId)
      .eq("date", today)
      .order("date")
      .limit(1)
      .maybeSingle();
    session = data as ClientSession | null;
  }
  if (!session) {
    // sin sesión hoy: la próxima pendiente
    const { data } = await supabase
      .from("client_sessions")
      .select("*")
      .eq("client_id", clientId)
      .eq("status", "pendiente")
      .gte("date", today)
      .order("date")
      .limit(1)
      .maybeSingle();
    session = data as ClientSession | null;
  }

  let exercises: Exercise[] = [];
  let logs: SetLog[] = [];
  let history: SetLog[] = [];
  if (session) {
    const exerciseIds = [
      ...new Set(
        session.blocks.flatMap((b) => [
          ...(b.exercise_ids ?? []),
          ...(b.exercises ?? []).map((e) => e.exercise_id),
        ])
      ),
    ];
    const [exRes, logsRes, histRes] = await Promise.all([
      exerciseIds.length
        ? supabase.from("exercises").select("*").in("id", exerciseIds)
        : Promise.resolve({ data: [] }),
      supabase.from("set_logs").select("*").eq("session_id", session.id),
      exerciseIds.length
        ? supabase
            .from("set_logs")
            .select("*")
            .eq("client_id", clientId)
            .neq("session_id", session.id)
            .in("exercise_id", exerciseIds)
            .order("created_at", { ascending: false })
            .limit(300)
        : Promise.resolve({ data: [] }),
    ]);
    exercises = exRes.data ?? [];
    logs = logsRes.data ?? [];
    history = histRes.data ?? [];
  }

  return (
    <div className="space-y-4">
      <Link href="/app" className="text-sm opacity-60 hover:opacity-100">
        ← Mi plan
      </Link>

      {session ? (
        <WorkoutPlayer
          session={session}
          exercises={exercises}
          logs={logs}
          history={history}
        />
      ) : (
        <p className="py-8 text-center text-sm opacity-60">
          No tienes sesiones pendientes. Tu coach te asignará el plan en breve.
        </p>
      )}

      <Link
        href="/app/wod?adaptar=1"
        className="block rounded-xl border border-dashed border-border p-3 text-center text-sm opacity-80 hover:opacity-100"
      >
        <Bot className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> ¿Entrenas en un box? <b>Adapta el WOD de hoy</b> a tus limitaciones
      </Link>
    </div>
  );
}
