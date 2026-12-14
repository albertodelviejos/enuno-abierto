"use client";

import { createClient } from "@/lib/supabase/client";
import { mutate } from "@/lib/supabase/must";
import { useState } from "react";
import type { PersonalBoard } from "@/lib/types";

const inputCls =
  "w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none";

// Lo que edita el panel: la fila sin account_id, que sella el trigger. Así vale
// también el panel vacío de quien aún no tiene fila.
type BoardFields = Pick<
  PersonalBoard,
  "user_id" | "focus_month" | "week_goals" | "day_targets" | "notes"
>;

const FIELDS: { key: keyof Omit<BoardFields, "user_id">; label: string; rows: number }[] = [
  { key: "focus_month", label: "Foco del mes", rows: 1 },
  { key: "week_goals", label: "Objetivos de la semana", rows: 2 },
  { key: "day_targets", label: "3 dianas de hoy", rows: 2 },
  { key: "notes", label: "Notas", rows: 3 },
];

// TSK-01: panel personal, se guarda al salir de cada campo
export function PersonalBoardForm({ board }: { board: BoardFields }) {
  const [form, setForm] = useState(board);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    const { error } = await mutate(createClient().from("personal_boards").upsert(form));
    // antes un fallo no decía nada: parecía guardado
    if (error) return setError(error);
    setSaved(true);
    setTimeout(() => setSaved(false), 1200);
  }

  return (
    <section className="space-y-3 rounded-xl border border-border p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium opacity-60">Mi panel</h2>
        {saved && <span className="text-xs text-success">Guardado ✓</span>}
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {FIELDS.map((f) => (
          <label key={f.key} className="block space-y-1 text-sm">
            <span className="text-xs opacity-60">{f.label}</span>
            <textarea
              rows={f.rows}
              value={form[f.key]}
              onChange={(e) =>
                setForm((v) => ({ ...v, [f.key]: e.target.value }))
              }
              onBlur={save}
              className={inputCls}
            />
          </label>
        ))}
      </div>
    </section>
  );
}
