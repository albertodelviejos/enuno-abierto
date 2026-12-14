"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type {
  AppForm,
  CardioTemplate,
  DayTask,
  Exercise,
  Program,
  ProgramSession,
  SessionBlock,
  VideoSession,
} from "@/lib/types";
import { BlockEditor } from "@/components/block-editor";
import { DayTasksEditor } from "@/components/day-tasks-editor";

const WEEKDAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const inputCls =
  "w-full rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

export function ProgramEditor({
  program,
  sessions,
  exercises,
  cardios,
  videos,
  forms,
}: {
  program: Program;
  sessions: ProgramSession[];
  exercises: Exercise[];
  cardios: CardioTemplate[];
  videos: VideoSession[];
  forms: AppForm[];
}) {
  const router = useRouter();
  const [week, setWeek] = useState(1);
  const [editing, setEditing] = useState<{
    id: string | null;
    weekday: number;
    title: string;
    blocks: SessionBlock[];
    tasks: DayTask[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const supabase = createClient();

  function openEditor(weekday: number, existing?: ProgramSession) {
    setEditing({
      id: existing?.id ?? null,
      weekday,
      title: existing?.title ?? "Sesión",
      blocks: existing?.blocks ?? [
        { name: "Bloque A", content: "", exercise_ids: [] },
      ],
      tasks: existing?.tasks ?? [],
    });
  }

  async function save() {
    if (!editing) return;
    setError(null);
    const row = {
      program_id: program.id,
      week,
      weekday: editing.weekday,
      title: editing.title,
      blocks: editing.blocks,
      tasks: editing.tasks,
    };
    const { error } = editing.id
      ? await supabase
          .from("program_sessions")
          .update(row)
          .eq("id", editing.id)
      : await supabase.from("program_sessions").insert(row);
    if (error) {
      setError(error.message);
      return;
    }
    setEditing(null);
    router.refresh();
  }

  async function removeSession(id: string) {
    setError(null);
    const { error } = await supabase.from("program_sessions").delete().eq("id", id);
    if (error) {
      setError("No se pudo eliminar la sesión.");
      return;
    }
    setEditing(null);
    router.refresh();
  }

  const weekSessions = sessions.filter((s) => s.week === week);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold">{program.name}</h1>
        <p className="text-sm opacity-60">
          {program.weeks} semana{program.weeks > 1 ? "s" : ""}
          {program.body_zone && ` · ${program.body_zone}`}
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {Array.from({ length: program.weeks }, (_, i) => i + 1).map((w) => (
          <button
            key={w}
            onClick={() => {
              setWeek(w);
              setEditing(null);
            }}
            className={`rounded-button px-3 py-1 text-sm ${
              week === w
                ? "bg-action text-action-ink font-medium"
                : "border border-border hover:bg-hovered"
            }`}
          >
            Semana {w}
          </button>
        ))}
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {WEEKDAYS.map((day, i) => {
          const weekday = i + 1;
          const session = weekSessions.find((s) => s.weekday === weekday);
          return (
            <button
              key={weekday}
              onClick={() => openEditor(weekday, session)}
              className={`min-h-24 rounded-xl border p-3 text-left text-sm ${
                session
                  ? "border-black/20 dark:border-white/25"
                  : "border-dashed border-border opacity-60 hover:opacity-100"
              }`}
            >
              <p className="text-xs font-medium opacity-60">{day}</p>
              {session ? (
                <>
                  <p className="mt-1 font-medium">{session.title}</p>
                  <p className="text-xs opacity-60">
                    {session.blocks.length} bloque
                    {session.blocks.length !== 1 && "s"}
                    {(session.tasks ?? []).length > 0 &&
                      ` · ${session.tasks.length} tarea${
                        session.tasks.length !== 1 ? "s" : ""
                      }`}
                  </p>
                </>
              ) : (
                <p className="mt-1">+ Añadir sesión</p>
              )}
            </button>
          );
        })}
      </div>

      {editing && (
        <section className="space-y-3 rounded-xl border border-border p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium opacity-60">
              Semana {week} · {WEEKDAYS[editing.weekday - 1]}
            </h2>
            {editing.id && (
              <button
                onClick={() => removeSession(editing.id!)}
                className="text-xs text-danger opacity-70 hover:opacity-100"
              >
                Eliminar sesión
              </button>
            )}
          </div>
          <input
            value={editing.title}
            onChange={(e) =>
              setEditing((s) => (s ? { ...s, title: e.target.value } : s))
            }
            placeholder="Título de la sesión"
            className={inputCls}
          />

          <BlockEditor
            blocks={editing.blocks}
            exercises={exercises}
            onChange={(blocks) => setEditing((s) => (s ? { ...s, blocks } : s))}
          />

          <DayTasksEditor
            tasks={editing.tasks}
            onChange={(tasks) => setEditing((s) => (s ? { ...s, tasks } : s))}
            cardios={cardios}
            videos={videos}
            forms={forms}
          />

          <div className="flex flex-wrap gap-2">
            <button
              onClick={save}
              className="rounded-button bg-action px-4 py-1.5 text-sm font-medium text-action-ink"
            >
              Guardar sesión
            </button>
            <button
              onClick={() => setEditing(null)}
              className="rounded-button px-3 py-1.5 text-sm opacity-60 hover:opacity-100"
            >
              Cancelar
            </button>
          </div>
          {error && <p className="text-sm text-danger">{error}</p>}
        </section>
      )}
    </div>
  );
}
