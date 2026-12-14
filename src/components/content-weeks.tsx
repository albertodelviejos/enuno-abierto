"use client";

import { createClient } from "@/lib/supabase/client";
import { localToday } from "@/lib/dates";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ContentWeek } from "@/lib/types";
import { Key, Sparkles, X } from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none";

// CNT-01: calendario de semanas temáticas · CNT-05: 7 historias de golpe
export function ContentWeeks({ weeks }: { weeks: ContentWeek[] }) {
  const router = useRouter();
  const [show, setShow] = useState(false);
  const [form, setForm] = useState({
    week_start: localToday(),
    kind: "captación",
    theme: "",
    lead_magnet: "",
    keyword: "",
    strategy_url: "",
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await createClient().from("content_weeks").insert(form);
    if (error) {
      setError("No se pudo crear la semana.");
      return;
    }
    setShow(false);
    setForm((f) => ({ ...f, theme: "", lead_magnet: "", keyword: "", strategy_url: "" }));
    router.refresh();
  }

  async function stories(weekId: string) {
    setError(null);
    setBusy(weekId);
    const res = await fetch("/api/ia", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "historias", id: weekId }),
    });
    setBusy(null);
    if (!res.ok) {
      setError("No se pudieron generar las historias.");
      return;
    }
    router.refresh();
  }

  async function remove(id: string) {
    await createClient().from("content_weeks").delete().eq("id", id);
    router.refresh();
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-medium">Semanas temáticas</h2>
          <p className="text-sm opacity-60">
            Tipo, tema, lead magnet y keyword de ManyChat de cada semana.
          </p>
        </div>
        <button
          onClick={() => setShow((v) => !v)}
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          + Semana
        </button>
      </div>

      {show && (
        <form
          onSubmit={add}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-3"
        >
          <input
            type="date"
            value={form.week_start}
            onChange={(e) => setForm((f) => ({ ...f, week_start: e.target.value }))}
            className={inputCls}
          />
          <select
            value={form.kind}
            onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}
            className={inputCls}
          >
            {["captación", "autoridad", "conexión", "venta"].map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <input
            required
            placeholder="Tema (ej. dolor lumbar en oficina)"
            value={form.theme}
            onChange={(e) => setForm((f) => ({ ...f, theme: e.target.value }))}
            className={`${inputCls} flex-1 min-w-44`}
          />
          <input
            placeholder="Lead magnet"
            value={form.lead_magnet}
            onChange={(e) => setForm((f) => ({ ...f, lead_magnet: e.target.value }))}
            className={`${inputCls} min-w-36`}
          />
          <input
            placeholder="Keyword ManyChat"
            value={form.keyword}
            onChange={(e) => setForm((f) => ({ ...f, keyword: e.target.value }))}
            className={`${inputCls} w-36`}
          />
          <input
            placeholder="PDF estrategia (URL)"
            value={form.strategy_url}
            onChange={(e) => setForm((f) => ({ ...f, strategy_url: e.target.value }))}
            className={`${inputCls} min-w-40`}
          />
          <button
            type="submit"
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
          >
            Crear
          </button>
        </form>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="grid gap-1.5 text-sm">
        {weeks.map((w) => (
          <div
            key={w.id}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2"
          >
            <span className="text-xs opacity-60">
              {new Date(w.week_start).toLocaleDateString("es-ES")}
            </span>
            <span className="rounded-full bg-surface px-2 py-0.5 text-xs">
              {w.kind}
            </span>
            <span className="flex-1 font-medium">{w.theme}</span>
            {w.keyword && (
              <span className="text-xs opacity-60"><Key className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> {w.keyword}</span>
            )}
            {w.strategy_url && (
              <a
                href={w.strategy_url}
                target="_blank"
                className="text-xs opacity-60 hover:opacity-100"
              >
                Estrategia ↗
              </a>
            )}
            <button
              onClick={() => stories(w.id)}
              disabled={busy === w.id}
              className="rounded-button border border-border px-2.5 py-1 text-xs disabled:opacity-40"
            >
              {busy === w.id ? "Generando…" : <><Sparkles className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> 7 historias</>}
            </button>
            <button
              onClick={() => remove(w.id)}
              className="text-xs opacity-40 hover:opacity-100"
            >
              <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
            </button>
          </div>
        ))}
        {!weeks.length && (
          <p className="text-sm opacity-60">Sin semanas planificadas.</p>
        )}
      </div>
    </section>
  );
}
