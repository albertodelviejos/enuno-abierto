"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { InternalResource } from "@/lib/types";
import { X } from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

// RSC-01: tutoriales (Loom, Docs) y documentos de estrategia del equipo
export function InternalResourcesManager({
  resources,
}: {
  resources: InternalResource[];
}) {
  const router = useRouter();
  const [form, setForm] = useState({ title: "", url: "", description: "" });

  async function add(e: React.FormEvent) {
    e.preventDefault();
    await createClient().from("internal_resources").insert(form);
    setForm({ title: "", url: "", description: "" });
    router.refresh();
  }

  async function remove(id: number) {
    await createClient().from("internal_resources").delete().eq("id", id);
    router.refresh();
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-medium">Recursos internos</h2>
        <p className="text-sm opacity-60">
          Tutoriales (Loom, Google Docs) y documentos de estrategia del equipo.
        </p>
      </div>
      <form onSubmit={add} className="flex flex-wrap gap-2">
        <input
          required
          placeholder="Título"
          value={form.title}
          onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          className={`${inputCls} flex-1 min-w-40`}
        />
        <input
          required
          placeholder="URL"
          value={form.url}
          onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
          className={`${inputCls} flex-1 min-w-40`}
        />
        <input
          placeholder="Descripción"
          value={form.description}
          onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          className={`${inputCls} flex-1 min-w-40`}
        />
        <button
          type="submit"
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          Añadir
        </button>
      </form>
      <div className="grid gap-1.5 text-sm">
        {resources.map((r) => (
          <div
            key={r.id}
            className="flex items-center gap-2 rounded-lg border border-border px-3 py-2"
          >
            <a
              href={r.url}
              target="_blank"
              className="flex-1 font-medium hover:underline"
            >
              {r.title}
            </a>
            {r.description && (
              <span className="text-xs opacity-60">{r.description}</span>
            )}
            <button
              onClick={() => remove(r.id)}
              className="text-xs opacity-40 hover:opacity-100"
            >
              <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
