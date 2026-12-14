"use client";

import { createClient } from "@/lib/supabase/client";
import { localToday } from "@/lib/dates";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type {
  Exercise,
  Program,
  RoutineTemplate,
  SessionBlock,
} from "@/lib/types";
import { BlockEditor } from "@/components/block-editor";

const WEEKDAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes"];
const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

export function RoutineEditor({
  routine,
  exercises,
  programs,
  clients,
}: {
  routine: RoutineTemplate;
  exercises: Exercise[];
  programs: Program[];
  clients: { id: string; full_name: string }[];
}) {
  const router = useRouter();
  const [name, setName] = useState(routine.name);
  const [description, setDescription] = useState(routine.description);
  const [tags, setTags] = useState(routine.tags);
  const [blocks, setBlocks] = useState<SessionBlock[]>(routine.blocks);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [assignClient, setAssignClient] = useState({
    client_id: "",
    date: localToday(),
  });
  const [assignProgram, setAssignProgram] = useState({
    program_id: "",
    week: "1",
    weekday: "1",
  });
  const [assignMsg, setAssignMsg] = useState<string | null>(null);

  const supabase = createClient();

  // en modo detallado, exercise_ids se deriva de la prescripción para que las
  // vistas antiguas (chips) sigan funcionando
  const normalized = () =>
    blocks.map((b) =>
      (b.exercises ?? []).length > 0
        ? { ...b, exercise_ids: b.exercises!.map((e) => e.exercise_id) }
        : b
    );

  async function save() {
    setError(null);
    setSaved(false);
    const { error } = await supabase
      .from("routine_templates")
      .update({ name, description, tags, blocks: normalized() })
      .eq("id", routine.id);
    if (error) {
      setError(error.message);
      return;
    }
    setSaved(true);
    router.refresh();
  }

  async function duplicate() {
    setError(null);
    const { data, error } = await supabase
      .from("routine_templates")
      .insert({
        name: `${name} (copia)`,
        description,
        tags,
        blocks: normalized(),
      })
      .select("id")
      .single();
    if (error) {
      setError(error.message);
      return;
    }
    router.push(`/biblioteca/rutinas/${data.id}`);
  }

  async function assignToClient(e: React.FormEvent) {
    e.preventDefault();
    setAssignMsg(null);
    setError(null);
    const { error } = await supabase.from("client_sessions").insert({
      client_id: assignClient.client_id,
      date: assignClient.date,
      title: name,
      blocks: normalized(),
    });
    if (error) {
      setError(error.message);
      return;
    }
    setAssignMsg("Sesión asignada al cliente ✓");
  }

  async function assignToProgram(e: React.FormEvent) {
    e.preventDefault();
    setAssignMsg(null);
    setError(null);
    const { data: existing } = await supabase
      .from("program_sessions")
      .select("id")
      .eq("program_id", assignProgram.program_id)
      .eq("week", Number(assignProgram.week))
      .eq("weekday", Number(assignProgram.weekday))
      .limit(1);
    if (existing?.length) {
      setError("Ese día del programa ya tiene sesión; elimínala primero.");
      return;
    }
    const { error } = await supabase.from("program_sessions").insert({
      program_id: assignProgram.program_id,
      week: Number(assignProgram.week),
      weekday: Number(assignProgram.weekday),
      title: name,
      blocks: normalized(),
    });
    if (error) {
      setError(error.message);
      return;
    }
    setAssignMsg("Sesión añadida al programa ✓");
  }

  const selectedWeeks =
    programs.find((p) => p.id === assignProgram.program_id)?.weeks ?? 1;

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 space-y-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre de la rutina"
            className={`${inputCls} w-full text-lg font-semibold`}
          />
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Descripción (opcional)"
            className={`${inputCls} w-full`}
          />
          <input
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="Etiquetas (fuerza, casa…)"
            className={`${inputCls} w-full`}
          />
        </div>
      </div>

      <BlockEditor
        blocks={blocks}
        exercises={exercises}
        onChange={setBlocks}
        extra={
          <button
            onClick={duplicate}
            className="text-xs opacity-60 hover:opacity-100"
          >
            Duplicar rutina
          </button>
        }
      />

      <div className="flex flex-wrap gap-2">
        <button
          onClick={save}
          className="rounded-button bg-action px-4 py-1.5 text-sm font-medium text-action-ink"
        >
          Guardar rutina
        </button>
        {saved && <span className="self-center text-sm text-success">Guardada ✓</span>}
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}

      <section className="space-y-3 rounded-xl border border-border p-4">
        <h2 className="text-sm font-medium opacity-60">
          Asignar (guarda primero los cambios)
        </h2>
        <form onSubmit={assignToClient} className="flex flex-wrap gap-2">
          <select
            required
            value={assignClient.client_id}
            onChange={(e) =>
              setAssignClient((a) => ({ ...a, client_id: e.target.value }))
            }
            className={`${inputCls} flex-1 min-w-44`}
          >
            <option value="">Cliente…</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </select>
          <input
            type="date"
            required
            value={assignClient.date}
            onChange={(e) =>
              setAssignClient((a) => ({ ...a, date: e.target.value }))
            }
            className={inputCls}
          />
          <button
            type="submit"
            className="rounded-button border border-border px-3 py-1.5 text-sm hover:bg-hovered"
          >
            Asignar a cliente
          </button>
        </form>
        <form onSubmit={assignToProgram} className="flex flex-wrap gap-2">
          <select
            required
            value={assignProgram.program_id}
            onChange={(e) =>
              setAssignProgram((a) => ({ ...a, program_id: e.target.value }))
            }
            className={`${inputCls} flex-1 min-w-44`}
          >
            <option value="">Programa…</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={assignProgram.week}
            onChange={(e) =>
              setAssignProgram((a) => ({ ...a, week: e.target.value }))
            }
            className={inputCls}
          >
            {Array.from({ length: selectedWeeks }, (_, i) => i + 1).map((w) => (
              <option key={w} value={w}>
                Semana {w}
              </option>
            ))}
          </select>
          <select
            value={assignProgram.weekday}
            onChange={(e) =>
              setAssignProgram((a) => ({ ...a, weekday: e.target.value }))
            }
            className={inputCls}
          >
            {WEEKDAYS.map((d, i) => (
              <option key={d} value={i + 1}>
                {d}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="rounded-button border border-border px-3 py-1.5 text-sm hover:bg-hovered"
          >
            Añadir al programa
          </button>
        </form>
        {assignMsg && <p className="text-sm text-success">{assignMsg}</p>}
      </section>
    </div>
  );
}
