"use client";

import { createClient } from "@/lib/supabase/client";
import { addDays, localToday, mondayOf } from "@/lib/dates";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AppForm, Exercise, Client, ClientSession } from "@/lib/types";
import { DayTasks } from "@/components/day-tasks";
import { ExerciseThumb } from "@/components/exercise-thumb";
import { resumenSeries } from "@/lib/training";
import { Check, Dumbbell, MessageSquare, SkipForward, StickyNote } from "lucide-react";

// Lo que hace falta para pintar y registrar las tareas del día sin salir de aquí.
export type DatosTareas = {
  metricDefs: { id: number; name: string; unit: string }[];
  forms: AppForm[];
  logs: { session_id: string; task_index: number }[];
  metricDates: string[];
  photoDates: string[];
  submittedFormIds: string[];
};

const complianceMsg = (pct: number) =>
  pct >= 80
    ? "¡Enorme! Sigue así"
    : pct >= 50
      ? "Buen ritmo, a por todas las de esta semana"
      : "Vamos a retomar el hábito, hoy es buen día para empezar";

export function ClientWeek({
  client,
  sessions,
  exercises,
  tareas,
}: {
  client: Client;
  sessions: ClientSession[];
  exercises: Exercise[];
  tareas?: DatosTareas;
}) {
  const router = useRouter();
  const [weekOffset, setWeekOffset] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [logging, setLogging] = useState<string | null>(null);
  const [log, setLog] = useState({ rpe: "7", pain: "0", feedback: "" });
  const [justDone, setJustDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const today = localToday();
  const monday = addDays(mondayOf(today), weekOffset * 7);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const weekSessions = sessions.filter((s) => weekDays.includes(s.date));

  const due = sessions.filter((s) => s.date <= today);
  const compliance = due.length
    ? Math.round(
        (due.filter((s) => s.status === "completada").length / due.length) * 100
      )
    : null;

  const exercise = (id: number) => exercises.find((e) => e.id === id);

  async function setStatus(
    sessionId: string,
    status: "completada" | "saltada" | "pendiente"
  ) {
    setError(null);
    const { error } = await createClient().rpc("complete_my_session", {
      p_session: sessionId,
      p_status: status,
      p_rpe: status === "completada" ? Number(log.rpe) : null,
      p_pain: status === "completada" ? Number(log.pain) : null,
      p_feedback: status === "completada" ? log.feedback : "",
    });
    if (error) {
      setError("No se pudo guardar. Inténtalo de nuevo.");
      return;
    }
    setLogging(null);
    setLog({ rpe: "7", pain: "0", feedback: "" });
    if (status === "completada") setJustDone(sessionId);
    router.refresh();
  }

  const firstName = client.full_name.split(" ")[0];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Hola, {firstName}</h1>
        {compliance !== null && (
          <p className="mt-1 text-sm opacity-70">
            Cumplimiento total:{" "}
            <b
              className={
                compliance >= 70
                  ? "text-success"
                  : "text-warning"
              }
            >
              {compliance} %
            </b>{" "}
            — {complianceMsg(compliance)}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between text-sm">
        <button
          onClick={() => setWeekOffset((w) => w - 1)}
          className="rounded-button border border-border px-2.5 py-1"
        >
          ←
        </button>
        <span className="font-medium">
          {weekOffset === 0
            ? "Esta semana"
            : weekOffset === 1
              ? "Semana que viene"
              : weekOffset === -1
                ? "Semana pasada"
                : new Date(weekDays[0]).toLocaleDateString("es-ES", {
                    day: "numeric",
                    month: "short",
                  }) +
                  " – " +
                  new Date(weekDays[6]).toLocaleDateString("es-ES", {
                    day: "numeric",
                    month: "short",
                  })}
        </span>
        <button
          onClick={() => setWeekOffset((w) => w + 1)}
          className="rounded-button border border-border px-2.5 py-1"
        >
          →
        </button>
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      {!weekSessions.length && (
        <p className="py-8 text-center text-sm opacity-60">
          No hay sesiones esta semana.
          {!sessions.length && " Tu coach te asignará el plan en breve."}
        </p>
      )}

      <div className="space-y-2">
        {weekSessions.map((s) => (
          <div
            key={s.id}
            className={`rounded-xl border p-3 ${
              s.date === today
                ? "border-accent/60"
                : "border-border"
            }`}
          >
            <button
              onClick={() => setOpen(open === s.id ? null : s.id)}
              className="flex w-full items-center gap-2 text-left text-sm"
            >
              <span className="flex-1">
                <span className="block text-xs capitalize opacity-60">
                  {new Date(s.date).toLocaleDateString("es-ES", {
                    weekday: "long",
                    day: "numeric",
                  })}
                  {s.date === today && " · hoy"}
                </span>
                <span
                  className={`font-medium ${
                    s.status === "completada"
                      ? "line-through opacity-60"
                      : s.status === "saltada"
                        ? "opacity-40"
                        : ""
                  }`}
                >
                  {s.title}
                </span>
                {(s.tasks ?? []).length > 0 && (
                  <span className="block text-xs opacity-60">
                    + {s.tasks.length} tarea{s.tasks.length !== 1 && "s"} más
                  </span>
                )}
              </span>
              <span className="text-lg">
                {s.status === "completada"
                  ? <Check className="h-4 w-4 text-success" aria-label="Hecho" />
                  : s.status === "saltada"
                    ? <SkipForward className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
                    : open === s.id
                      ? "▾"
                      : "▸"}
              </span>
            </button>

            {open === s.id && (
              <div className="mt-3 space-y-3 border-t border-border  pt-3 text-sm">
                <a
                  href={`/app/wod?id=${s.id}`}
                  className="block rounded-lg border border-border py-2 text-center text-sm font-medium hover:bg-hovered"
                >
                  <Dumbbell className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Abrir entrenamiento (vídeos y registro por serie)
                </a>
                {s.blocks.map((b, i) => {
                  // con prescripción se enseñan las series; si no, solo los ejercicios
                  const filas = (b.exercises ?? []).length
                    ? (b.exercises ?? []).map((p) => ({
                        ex: exercise(p.exercise_id),
                        resumen: resumenSeries(p.sets),
                        notas: p.notes,
                      }))
                    : (b.exercise_ids ?? []).map((id) => ({
                        ex: exercise(id),
                        resumen: "",
                        notas: "",
                      }));
                  const rondas =
                    b.kind === "superserie" || b.kind === "circuito"
                      ? `${b.kind === "superserie" ? "Superserie" : "Circuito"}${
                          b.rounds ? ` ×${b.rounds}` : ""
                        }`
                      : null;
                  return (
                    <div key={i} className="space-y-1.5">
                      {(b.name || rondas) && (
                        <p className="text-xs font-medium uppercase tracking-wide opacity-50">
                          {b.name}
                          {b.name && rondas && " · "}
                          {rondas}
                        </p>
                      )}
                      {b.content && (
                        <p className="whitespace-pre-wrap opacity-80">
                          {b.content}
                        </p>
                      )}
                      {filas.map(({ ex, resumen, notas }, k) =>
                        ex ? (
                          <a
                            key={k}
                            href={ex.video_url || undefined}
                            target={ex.video_url ? "_blank" : undefined}
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 rounded-lg border border-border p-1.5 hover:bg-hovered"
                          >
                            <ExerciseThumb
                              name={ex.name}
                              thumbnailUrl={ex.thumbnail_url}
                              videoUrl=""
                              className="w-14"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm leading-snug">
                                {ex.name}
                              </span>
                              {resumen && (
                                <span className="block text-xs opacity-60">
                                  {resumen}
                                </span>
                              )}
                              {notas && (
                                <span className="block text-xs opacity-50">
                                  <StickyNote className="inline h-3.5 w-3.5 shrink-0 align-[-2px] text-muted" aria-hidden="true" /> {notas}
                                </span>
                              )}
                            </span>
                            {ex.video_url && (
                              <span className="text-xs opacity-40">▶</span>
                            )}
                          </a>
                        ) : null
                      )}
                    </div>
                  );
                })}

                {tareas && (s.tasks ?? []).length > 0 && (
                  <DayTasks
                    clientId={client.id}
                    sessionId={s.id}
                    date={s.date}
                    tasks={s.tasks}
                    metricDefs={tareas.metricDefs}
                    forms={tareas.forms}
                    doneIndexes={tareas.logs
                      .filter((l) => l.session_id === s.id)
                      .map((l) => l.task_index)}
                    metricDates={tareas.metricDates}
                    photoDates={tareas.photoDates}
                    submittedFormIds={tareas.submittedFormIds}
                  />
                )}

                {s.status === "pendiente" && logging !== s.id && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => setLogging(s.id)}
                      className="flex-1 rounded-button bg-action py-2 font-medium text-action-ink"
                    >
                      Completar sesión
                    </button>
                    <button
                      onClick={() => setStatus(s.id, "saltada")}
                      className="rounded-button border border-border px-3 text-xs opacity-70"
                    >
                      Saltar
                    </button>
                  </div>
                )}

                {logging === s.id && (
                  <div className="space-y-3">
                    <label className="block">
                      <span className="text-xs opacity-60">
                        Esfuerzo (RPE): <b>{log.rpe}</b>/10
                      </span>
                      <input
                        type="range"
                        min="1"
                        max="10"
                        value={log.rpe}
                        onChange={(e) =>
                          setLog((l) => ({ ...l, rpe: e.target.value }))
                        }
                        className="w-full accent-current"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs opacity-60">
                        Dolor: <b>{log.pain}</b>/10
                      </span>
                      <input
                        type="range"
                        min="0"
                        max="10"
                        value={log.pain}
                        onChange={(e) =>
                          setLog((l) => ({ ...l, pain: e.target.value }))
                        }
                        className="w-full accent-current"
                      />
                    </label>
                    <textarea
                      placeholder="¿Cómo ha ido? (opcional)"
                      value={log.feedback}
                      onChange={(e) =>
                        setLog((l) => ({ ...l, feedback: e.target.value }))
                      }
                      rows={2}
                      className="w-full rounded-lg border border-border bg-transparent px-3 py-2 outline-none"
                    />
                    <button
                      onClick={() => setStatus(s.id, "completada")}
                      className="w-full rounded-button bg-action py-2 font-medium text-action-ink"
                    >
                      Terminar sesión
                    </button>
                  </div>
                )}

                {s.status !== "pendiente" && (
                  <div className="flex items-center justify-between">
                    {s.status === "completada" && s.rpe !== null ? (
                      <span className="text-xs opacity-60">
                        RPE {s.rpe} · dolor {s.pain}
                      </span>
                    ) : (
                      <span />
                    )}
                    <button
                      onClick={() => setStatus(s.id, "pendiente")}
                      className="text-xs opacity-40 hover:opacity-100"
                    >
                      Reabrir
                    </button>
                  </div>
                )}

                {justDone === s.id && client.whatsapp_group && (
                  <a
                    href={client.whatsapp_group}
                    target="_blank"
                    className="block rounded-lg border border-success/40 bg-success-wash py-2 text-center font-medium text-success-ink"
                  >
                    <MessageSquare className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Cuéntale a tu coach cómo ha ido
                  </a>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
