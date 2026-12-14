"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ClientResource } from "@/lib/types";
import { X } from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

export function ClientResourcesManager({
  resources,
}: {
  resources: ClientResource[];
}) {
  const router = useRouter();
  const [form, setForm] = useState({ title: "", url: "", description: "" });
  const [error, setError] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await createClient()
      .from("client_resources")
      .insert({ ...form, position: resources.length });
    if (error) {
      setError(error.message);
      return;
    }
    setForm({ title: "", url: "", description: "" });
    router.refresh();
  }

  async function remove(id: number) {
    await createClient().from("client_resources").delete().eq("id", id);
    router.refresh();
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-medium">Recursos para clientes</h2>
        <p className="text-sm opacity-60">
          Videos, guías y enlaces que los clientes ven en su app.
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
          placeholder="URL (video, PDF…)"
          value={form.url}
          onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
          className={`${inputCls} flex-1 min-w-40`}
        />
        <input
          placeholder="Descripción (opcional)"
          value={form.description}
          onChange={(e) =>
            setForm((f) => ({ ...f, description: e.target.value }))
          }
          className={`${inputCls} flex-1 min-w-40`}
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
        {resources.map((r) => (
          <div
            key={r.id}
            className="flex items-center gap-2 rounded-lg border border-border px-3 py-2"
          >
            <span className="flex-1">
              <span className="font-medium">{r.title}</span>
              {r.description && (
                <span className="opacity-60"> · {r.description}</span>
              )}
            </span>
            {r.url && (
              <a
                href={r.url}
                target="_blank"
                className="text-xs opacity-60 hover:opacity-100"
              >
                Abrir ↗
              </a>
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
