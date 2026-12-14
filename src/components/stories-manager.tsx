"use client";

import { createClient } from "@/lib/supabase/client";
import { mutate } from "@/lib/supabase/must";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SuccessStory } from "@/lib/types";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

export function StoriesManager({ stories }: { stories: SuccessStory[] }) {
  const router = useRouter();
  const [fields, setFields] = useState({ name: "", problem: "", video_url: "" });
  const [error, setError] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await mutate(createClient().from("success_stories").insert(fields));
    if (error) return setError(error);
    setFields({ name: "", problem: "", video_url: "" });
    router.refresh();
  }

  async function remove(id: number) {
    setError(null);
    const { error } = await mutate(
      createClient().from("success_stories").delete().eq("id", id),
      "No se pudo borrar. Inténtalo de nuevo."
    );
    if (error) return setError(error);
    router.refresh();
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-medium">Casos de éxito</h2>
        <p className="text-sm opacity-60">
          Catalogados por objetivo; se usan al enviar el caso por WhatsApp y se
          muestran en la landing de agendado.
        </p>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}

      <form onSubmit={add} className="flex flex-wrap gap-2">
        <input
          required
          placeholder="Nombre (p. ej. Ana)"
          value={fields.name}
          onChange={(e) => setFields((f) => ({ ...f, name: e.target.value }))}
          className={inputCls}
        />
        <input
          required
          placeholder="Objetivo (p. ej. perder 15 kg tras el embarazo)"
          value={fields.problem}
          onChange={(e) =>
            setFields((f) => ({ ...f, problem: e.target.value }))
          }
          className={`${inputCls} flex-1 min-w-48`}
        />
        <input
          placeholder="URL del vídeo"
          value={fields.video_url}
          onChange={(e) =>
            setFields((f) => ({ ...f, video_url: e.target.value }))
          }
          className={`${inputCls} flex-1 min-w-48`}
        />
        <button
          type="submit"
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          Añadir
        </button>
      </form>

      <div className="grid gap-2">
        {stories.map((s) => (
          <div
            key={s.id}
            className="flex items-center gap-3 rounded-xl border border-border p-3 text-sm"
          >
            <div className="min-w-0 flex-1">
              <span className="font-medium">{s.name}</span>
              <span className="opacity-60"> — {s.problem}</span>
              {s.video_url && (
                <a
                  href={s.video_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-2 underline opacity-60"
                >
                  vídeo
                </a>
              )}
            </div>
            <button
              onClick={() => remove(s.id)}
              className="text-xs opacity-40 hover:opacity-100"
            >
              Eliminar
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
