"use client";

import { createClient } from "@/lib/supabase/client";
import { useState } from "react";
import type { Program } from "@/lib/types";

// LIB-06: mensaje que ve el cliente en su plan durante cada semana del programa
export function WeekMessagesEditor({ program }: { program: Program }) {
  const [messages, setMessages] = useState<Record<number, string>>(
    Object.fromEntries(
      (program.week_messages ?? []).map((m) => [m.week, m.text])
    )
  );
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rolling, setRolling] = useState(program.rolling);

  async function toggleRolling(value: boolean) {
    setRolling(value);
    await createClient()
      .from("programs")
      .update({ rolling: value })
      .eq("id", program.id);
  }

  async function save() {
    setError(null);
    setSaved(false);
    const week_messages = Object.entries(messages)
      .filter(([, text]) => text.trim())
      .map(([week, text]) => ({ week: Number(week), text: text.trim() }));
    const { error } = await createClient()
      .from("programs")
      .update({ week_messages })
      .eq("id", program.id);
    if (error) {
      setError("No se pudo guardar.");
      return;
    }
    setSaved(true);
  }

  return (
    <section className="space-y-3 rounded-xl border border-border p-4">
      <div>
        <h2 className="text-sm font-medium opacity-60">
          Mensajes por semana (in-app)
        </h2>
        <p className="text-xs opacity-50">
          El cliente los ve en su plan durante esa semana del programa.
        </p>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={rolling}
          onChange={(e) => toggleRolling(e.target.checked)}
        />
        Programa grupal «rolling»: todos los clientes van por la misma semana
        (ciclo por semana natural)
      </label>
      <div className="grid gap-2">
        {Array.from({ length: program.weeks }, (_, i) => i + 1).map((w) => (
          <label key={w} className="flex items-center gap-2 text-sm">
            <span className="w-16 shrink-0 text-xs opacity-60">Semana {w}</span>
            <input
              value={messages[w] ?? ""}
              onChange={(e) =>
                setMessages((m) => ({ ...m, [w]: e.target.value }))
              }
              placeholder="Ej. Semana de descarga: baja pesos un 20 %"
              className="flex-1 rounded-lg border border-border bg-transparent px-3 py-1.5 outline-none"
            />
          </label>
        ))}
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      {saved && <p className="text-sm text-success">Guardado ✓</p>}
      <button
        onClick={save}
        className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
      >
        Guardar mensajes
      </button>
    </section>
  );
}
