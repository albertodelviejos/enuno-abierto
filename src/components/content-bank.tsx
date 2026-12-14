"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ContentIdea } from "@/lib/types";
import { X } from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none";

const KINDS: Record<ContentIdea["kind"], string> = {
  idea: "Idea",
  gancho: "Gancho",
  lead_magnet: "Lead magnet",
};

// CNT-10: banco de ideas, ganchos y lead magnets
export function ContentBank({ ideas }: { ideas: ContentIdea[] }) {
  const router = useRouter();
  const [form, setForm] = useState({ kind: "idea", text: "", tags: "" });
  const [filter, setFilter] = useState("todas");

  async function add(e: React.FormEvent) {
    e.preventDefault();
    await createClient().from("content_ideas").insert(form);
    setForm((f) => ({ ...f, text: "", tags: "" }));
    router.refresh();
  }

  async function toggleUsed(i: ContentIdea) {
    await createClient()
      .from("content_ideas")
      .update({ used: !i.used })
      .eq("id", i.id);
    router.refresh();
  }

  async function remove(id: number) {
    await createClient().from("content_ideas").delete().eq("id", id);
    router.refresh();
  }

  const visible = ideas.filter(
    (i) => filter === "todas" || i.kind === filter
  );

  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-medium">Banco de recursos</h2>
        <p className="text-sm opacity-60">
          Ideas, ganchos y lead magnets — marca lo ya usado.
        </p>
      </div>

      <form onSubmit={add} className="flex flex-wrap gap-2">
        <select
          value={form.kind}
          onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}
          className={inputCls}
        >
          {Object.entries(KINDS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <input
          required
          placeholder="Texto"
          value={form.text}
          onChange={(e) => setForm((f) => ({ ...f, text: e.target.value }))}
          className={`${inputCls} flex-1 min-w-44`}
        />
        <input
          placeholder="Etiquetas (lumbar, oficina…)"
          value={form.tags}
          onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))}
          className={`${inputCls} w-48`}
        />
        <button
          type="submit"
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          Añadir
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5 text-xs">
        {["todas", "idea", "gancho", "lead_magnet"].map((k) => (
          <button
            key={k}
            onClick={() => setFilter(k)}
            className={`rounded-full px-2.5 py-1 ${
              filter === k
                ? "bg-action text-action-ink"
                : "border border-border opacity-70"
            }`}
          >
            {k === "todas" ? "Todo" : KINDS[k as ContentIdea["kind"]]}
          </button>
        ))}
      </div>

      <div className="grid gap-1.5 text-sm">
        {visible.map((i) => (
          <div
            key={i.id}
            className={`flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2 ${
              i.used ? "opacity-40" : ""
            }`}
          >
            <span className="text-xs">{KINDS[i.kind]}</span>
            <span className="flex-1">{i.text}</span>
            {i.tags && <span className="text-xs opacity-50">{i.tags}</span>}
            <button
              onClick={() => toggleUsed(i)}
              className="text-xs opacity-60 hover:opacity-100"
            >
              {i.used ? "Usado ✓" : "Marcar usado"}
            </button>
            <button
              onClick={() => remove(i.id)}
              className="text-xs opacity-40 hover:opacity-100"
            >
              <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
            </button>
          </div>
        ))}
        {!visible.length && (
          <p className="text-sm opacity-60">Nada en el banco todavía.</p>
        )}
      </div>
    </section>
  );
}
