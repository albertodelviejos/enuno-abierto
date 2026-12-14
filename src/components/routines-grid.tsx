"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import type { RoutineSummary } from "@/lib/types";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

export function RoutinesGrid({ routines }: { routines: RoutineSummary[] }) {
  const router = useRouter();
  const [fields, setFields] = useState({ name: "", tags: "" });
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { data, error } = await createClient()
      .from("routine_templates")
      .insert({ name: fields.name, tags: fields.tags })
      .select("id")
      .single();
    if (error) return setError(error.message);
    router.push(`/biblioteca/rutinas/${data.id}`);
  }

  // El listado viene de la vista de resumen (sin blocks, que son megas); para duplicar
  // se piden los bloques de esa única rutina en el momento.
  async function duplicar(r: RoutineSummary) {
    setError(null);
    setOcupado(r.id);
    const supabase = createClient();
    const { data: origen, error: e1 } = await supabase
      .from("routine_templates")
      .select("blocks, description")
      .eq("id", r.id)
      .single();
    if (e1) {
      setOcupado(null);
      return setError(e1.message);
    }
    const { data, error } = await supabase
      .from("routine_templates")
      .insert({
        name: `${r.name} (copia)`,
        description: origen.description,
        tags: r.tags,
        blocks: origen.blocks,
      })
      .select("id")
      .single();
    setOcupado(null);
    if (error) return setError(error.message);
    router.push(`/biblioteca/rutinas/${data.id}`);
  }

  async function borrar(id: string) {
    const { error } = await createClient()
      .from("routine_templates")
      .delete()
      .eq("id", id);
    if (error) return setError(error.message);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {abierto ? (
        <form
          onSubmit={crear}
          className="flex flex-wrap gap-2 rounded-xl border border-border bg-surface p-3"
        >
          <input
            required
            placeholder="Nombre (p. ej. Día 1 — Fullbody)"
            value={fields.name}
            onChange={(e) => setFields((f) => ({ ...f, name: e.target.value }))}
            className={`${inputCls} flex-1 min-w-52`}
          />
          <input
            placeholder="Etiquetas (fuerza, casa…)"
            value={fields.tags}
            onChange={(e) => setFields((f) => ({ ...f, tags: e.target.value }))}
            className={`${inputCls} w-44`}
          />
          <button
            type="submit"
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
          >
            Crear y editar
          </button>
          <button
            type="button"
            onClick={() => setAbierto(false)}
            className="rounded-button px-3 py-1.5 text-sm opacity-60 hover:opacity-100"
          >
            Cancelar
          </button>
        </form>
      ) : (
        <button
          onClick={() => setAbierto(true)}
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          Crear una rutina
        </button>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {routines.map((r) => (
          <div
            key={r.id}
            className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-3"
          >
            <Link
              href={`/biblioteca/rutinas/${r.id}`}
              className="text-sm font-medium leading-snug hover:underline"
            >
              {r.name}
            </Link>
            <p className="text-xs opacity-60">
              {r.block_count} bloque{r.block_count !== 1 && "s"} ·{" "}
              {r.exercise_count} ejercicio{r.exercise_count !== 1 && "s"}
              {r.tags && ` · ${r.tags}`}
            </p>
            {r.description && (
              <p className="line-clamp-2 text-xs opacity-50">{r.description}</p>
            )}
            <div className="mt-auto flex items-center gap-2 text-xs">
              {r.author && (
                <span className="flex-1 truncate opacity-50">{r.author}</span>
              )}
              <button
                onClick={() => duplicar(r)}
                disabled={ocupado === r.id}
                className="opacity-40 hover:opacity-100 disabled:opacity-20"
              >
                {ocupado === r.id ? "Duplicando…" : "Duplicar"}
              </button>
              <button
                onClick={() => borrar(r.id)}
                className="opacity-40 hover:opacity-100"
              >
                Eliminar
              </button>
            </div>
          </div>
        ))}
      </div>
      {!routines.length && (
        <p className="text-sm opacity-60">Ninguna rutina con esos filtros.</p>
      )}
    </div>
  );
}
