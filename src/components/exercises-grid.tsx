"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Exercise } from "@/lib/types";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

const vacio = {
  name: "",
  video_url: "",
  thumbnail_url: "",
  tags: "",
  body_zone: "",
  muscle_group: "",
  equipment: "",
  technique: "",
  notes: "",
};

// Miniatura deducida de YouTube cuando el ejercicio no trae una (Vimeo requiere su API)
function miniaturaDe(url: string) {
  const m = url.match(
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{6,})/
  );
  return m ? `https://img.youtube.com/vi/${m[1]}/mqdefault.jpg` : "";
}

function chips(ex: Exercise) {
  return [
    ...ex.tags.split(",").map((t) => t.trim()),
    ex.muscle_group,
    ex.equipment,
    ex.body_zone,
  ].filter(Boolean);
}

export function ExercisesGrid({ exercises }: { exercises: Exercise[] }) {
  const router = useRouter();
  const [fields, setFields] = useState(vacio);
  const [editando, setEditando] = useState<number | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set(key: keyof typeof vacio) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setFields((f) => ({ ...f, [key]: e.target.value }));
  }

  function editar(ex: Exercise) {
    setEditando(ex.id);
    setAbierto(true);
    setFields({
      name: ex.name,
      video_url: ex.video_url,
      thumbnail_url: ex.thumbnail_url,
      tags: ex.tags,
      body_zone: ex.body_zone,
      muscle_group: ex.muscle_group,
      equipment: ex.equipment,
      technique: ex.technique,
      notes: ex.notes,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cerrar() {
    setEditando(null);
    setAbierto(false);
    setFields(vacio);
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const payload = {
      ...fields,
      thumbnail_url: fields.thumbnail_url || miniaturaDe(fields.video_url),
    };
    const supabase = createClient();
    const { error } = editando
      ? await supabase.from("exercises").update(payload).eq("id", editando)
      : await supabase.from("exercises").insert(payload);
    if (error) {
      setError(error.message);
      return;
    }
    cerrar();
    router.refresh();
  }

  async function borrar(id: number) {
    const supabase = createClient();
    const { error } = await supabase.from("exercises").delete().eq("id", id);
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {abierto ? (
        <form
          onSubmit={guardar}
          className="space-y-2 rounded-xl border border-border bg-surface p-3"
        >
          <div className="flex flex-wrap gap-2">
            <input
              required
              placeholder="Nombre (p. ej. Sentadilla búlgara)"
              value={fields.name}
              onChange={set("name")}
              className={`${inputCls} flex-1 min-w-52`}
            />
            <input
              placeholder="URL del vídeo (YouTube/Vimeo)"
              value={fields.video_url}
              onChange={set("video_url")}
              className={`${inputCls} flex-1 min-w-52`}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              placeholder="Etiquetas separadas por comas (empuje, sin material…)"
              value={fields.tags}
              onChange={set("tags")}
              className={`${inputCls} flex-1 min-w-52`}
            />
            <input
              placeholder="Grupo muscular"
              value={fields.muscle_group}
              onChange={set("muscle_group")}
              className={`${inputCls} w-40`}
            />
            <input
              placeholder="Material"
              value={fields.equipment}
              onChange={set("equipment")}
              className={`${inputCls} w-36`}
            />
          </div>
          <textarea
            placeholder="Instrucciones de técnica (las verá el cliente)"
            value={fields.technique}
            onChange={set("technique")}
            rows={2}
            className={`${inputCls} w-full`}
          />
          <div className="flex flex-wrap items-center gap-2">
            <input
              placeholder="Notas internas"
              value={fields.notes}
              onChange={set("notes")}
              className={`${inputCls} flex-1 min-w-44`}
            />
            <button
              type="submit"
              className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
            >
              {editando ? "Guardar cambios" : "Añadir ejercicio"}
            </button>
            <button
              type="button"
              onClick={cerrar}
              className="rounded-button px-3 py-1.5 text-sm opacity-60 hover:opacity-100"
            >
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <button
          onClick={() => setAbierto(true)}
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          Crear un ejercicio
        </button>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {exercises.map((ex) => {
          const thumb = ex.thumbnail_url || miniaturaDe(ex.video_url);
          const etiquetas = chips(ex);
          return (
            <div
              key={ex.id}
              className="group overflow-hidden rounded-xl border border-border bg-surface"
            >
              <a
                href={ex.video_url || undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="block aspect-video bg-background"
                title={ex.video_url ? "Ver el vídeo" : undefined}
              >
                {thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={thumb}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="flex h-full items-center justify-center text-2xl opacity-20">
                    {ex.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
              </a>
              <div className="space-y-2 p-3">
                <p className="text-sm font-medium leading-snug">{ex.name}</p>
                {etiquetas.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {etiquetas.slice(0, 4).map((t, i) => (
                      <span
                        key={`${t}-${i}`}
                        className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px]"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-2 text-xs">
                  {ex.author && (
                    <span className="flex-1 truncate opacity-50">{ex.author}</span>
                  )}
                  <button
                    onClick={() => editar(ex)}
                    className="opacity-40 hover:opacity-100"
                  >
                    Editar
                  </button>
                  <button
                    onClick={() => borrar(ex.id)}
                    className="opacity-40 hover:opacity-100"
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {!exercises.length && (
        <p className="text-sm opacity-60">
          Ningún ejercicio con esos filtros.
        </p>
      )}
    </div>
  );
}
