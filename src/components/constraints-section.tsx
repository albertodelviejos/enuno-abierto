"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Exercise, ClientConstraint } from "@/lib/types";

const inputCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none";

export const CONSTRAINT_LABELS: Record<ClientConstraint["kind"], string> = {
  adaptacion: "Adaptación",
  condicion: "Condición",
  bloqueo: "Bloqueo",
};

export function ConstraintsSection({
  clientId,
  exercises,
  constraints,
}: {
  clientId: string;
  exercises: Exercise[];
  constraints: ClientConstraint[];
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    kind: "adaptacion",
    exercise_id: "",
    note: "",
  });
  const [error, setError] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await createClient().from("client_constraints").insert({
      client_id: clientId,
      kind: form.kind,
      exercise_id: form.exercise_id ? Number(form.exercise_id) : null,
      note: form.note,
    });
    if (error) {
      setError("No se pudo guardar.");
      return;
    }
    setForm({ kind: "adaptacion", exercise_id: "", note: "" });
    router.refresh();
  }

  async function toggle(c: ClientConstraint) {
    await createClient()
      .from("client_constraints")
      .update({ active: !c.active })
      .eq("id", c.id);
    router.refresh();
  }

  const exName = (id: number | null) =>
    id === null ? "General" : exercises.find((e) => e.id === id)?.name ?? "?";

  return (
    <section className="space-y-3 rounded-xl border border-border p-4">
      <h2 className="text-sm font-medium opacity-60">
        Control de cargas — adaptaciones y bloqueos
      </h2>

      <form onSubmit={add} className="flex flex-wrap items-center gap-2">
        <select
          value={form.kind}
          onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}
          className={inputCls}
        >
          {Object.entries(CONSTRAINT_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <select
          value={form.exercise_id}
          onChange={(e) =>
            setForm((f) => ({ ...f, exercise_id: e.target.value }))
          }
          className={inputCls}
        >
          <option value="">General (sin ejercicio)</option>
          {exercises.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {ex.name}
            </option>
          ))}
        </select>
        <input
          required
          placeholder="Nota (ej. sustituir por goblet squat)"
          value={form.note}
          onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
          className={`${inputCls} flex-1 min-w-44`}
        />
        <button
          type="submit"
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          Añadir
        </button>
      </form>
      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="grid gap-1.5 text-sm">
        {constraints.map((c) => (
          <div
            key={c.id}
            className={`flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2 ${
              c.active ? "" : "opacity-40"
            }`}
          >
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                c.kind === "bloqueo"
                  ? "bg-danger-wash border border-danger/30 text-danger-ink"
                  : c.kind === "adaptacion"
                    ? "bg-warning-wash border border-warning/30 text-warning-ink"
                    : "bg-surface"
              }`}
            >
              {CONSTRAINT_LABELS[c.kind]}
            </span>
            <span className="font-medium">{exName(c.exercise_id)}</span>
            <span className="flex-1 opacity-70">{c.note}</span>
            <button
              onClick={() => toggle(c)}
              className="text-xs opacity-40 hover:opacity-100"
            >
              {c.active ? "Desactivar" : "Reactivar"}
            </button>
          </div>
        ))}
        {!constraints.length && (
          <p className="text-sm opacity-60">Sin adaptaciones ni bloqueos.</p>
        )}
      </div>
    </section>
  );
}
