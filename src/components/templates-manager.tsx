"use client";

import { createClient } from "@/lib/supabase/client";
import { mutate } from "@/lib/supabase/must";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { MessageTemplate } from "@/lib/types";
import { X } from "lucide-react";

export function TemplatesManager({
  templates,
}: {
  templates: MessageTemplate[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<number | null>(null);
  const [body, setBody] = useState("");
  const [newTpl, setNewTpl] = useState({ label: "", body: "" });
  const [error, setError] = useState<string | null>(null);

  async function addPersonal(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    setError(null);
    const { error } = await mutate(
      supabase.from("message_templates").insert({
        context: "custom",
        label: newTpl.label,
        body: newTpl.body,
        owner_id: user!.id,
      })
    );
    if (error) return setError(error);
    setNewTpl({ label: "", body: "" });
    router.refresh();
  }

  async function remove(id: number) {
    setError(null);
    const { error } = await mutate(
      createClient().from("message_templates").delete().eq("id", id),
      "No se pudo borrar. Inténtalo de nuevo."
    );
    if (error) return setError(error);
    router.refresh();
  }

  async function save(id: number) {
    setError(null);
    const { error } = await mutate(
      createClient().from("message_templates").update({ body }).eq("id", id)
    );
    // el editor sigue abierto con el texto: no se pierde lo escrito
    if (error) return setError(error);
    setEditing(null);
    router.refresh();
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-medium">Plantillas de mensajes</h2>
        <p className="text-sm opacity-60">
          Variables disponibles: {"{{lead.nombre}}"}, {"{{closer.nombre}}"},{" "}
          {"{{cita.fecha}}"}, {"{{cita.hora}}"}, {"{{cita.meet}}"},{" "}
          {"{{caso.nombre}}"}, {"{{caso.problema}}"}, {"{{caso.video}}"}
        </p>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      {templates.map((t) => (
        <div
          key={t.id}
          className="rounded-xl border border-border p-4 text-sm"
        >
          <div className="flex items-center justify-between">
            <p className="font-medium">
              {t.label}
              {t.owner_id && (
                <span className="ml-1.5 rounded-full bg-surface px-2 py-0.5 text-xs opacity-70">
                  mía
                </span>
              )}
            </p>
            {editing !== t.id && (
              <button
                onClick={() => {
                  setEditing(t.id);
                  setBody(t.body);
                }}
                className="text-xs opacity-60 hover:opacity-100"
              >
                Editar
              </button>
            )}
            {t.owner_id && editing !== t.id && (
              <button
                onClick={() => remove(t.id)}
                className="ml-2 text-xs opacity-40 hover:opacity-100"
              >
                <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
              </button>
            )}
          </div>
          {editing === t.id ? (
            <div className="mt-2 space-y-2">
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={4}
                className="w-full rounded-lg border border-border bg-transparent px-3 py-2 outline-none"
              />
              <div className="flex gap-2">
                <button
                  onClick={() => save(t.id)}
                  className="rounded-button bg-action px-3 py-1 text-xs font-medium text-action-ink"
                >
                  Guardar
                </button>
                <button
                  onClick={() => setEditing(null)}
                  className="rounded-button border border-border px-3 py-1 text-xs"
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <p className="mt-1 whitespace-pre-wrap opacity-70">{t.body}</p>
          )}
        </div>
      ))}

      {/* RSC-02: mensajes prefijados propios de cada miembro */}
      <form
        onSubmit={addPersonal}
        className="space-y-2 rounded-xl border border-dashed border-border p-4 text-sm"
      >
        <p className="text-xs font-medium opacity-60">
          Nueva plantilla personal (solo la ves tú)
        </p>
        <input
          required
          placeholder="Nombre (ej. Seguimiento post-llamada)"
          value={newTpl.label}
          onChange={(e) => setNewTpl((f) => ({ ...f, label: e.target.value }))}
          className="w-full rounded-lg border border-border bg-transparent px-3 py-1.5 outline-none"
        />
        <textarea
          required
          rows={3}
          placeholder="Texto del mensaje (admite las mismas variables)"
          value={newTpl.body}
          onChange={(e) => setNewTpl((f) => ({ ...f, body: e.target.value }))}
          className="w-full rounded-lg border border-border bg-transparent px-3 py-2 outline-none"
        />
        <button
          type="submit"
          className="rounded-button bg-action px-3 py-1.5 text-xs font-medium text-action-ink"
        >
          Crear plantilla personal
        </button>
      </form>
    </section>
  );
}
