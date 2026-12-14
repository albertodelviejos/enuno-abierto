"use client";

import { createClient } from "@/lib/supabase/client";
import { localToday } from "@/lib/dates";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { MetricDef, ClientMetric } from "@/lib/types";
import { MetricChart } from "@/components/metric-chart";

const inputCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none";

export function MetricsSection({
  clientId,
  defs,
  metrics,
  canEdit = true,
}: {
  clientId: string;
  defs: MetricDef[];
  metrics: ClientMetric[];
  canEdit?: boolean;
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    metric_id: String(defs[0]?.id ?? ""),
    date: localToday(),
    value: "",
  });
  const [error, setError] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await createClient().from("client_metrics").insert({
      client_id: clientId,
      metric_id: Number(form.metric_id),
      date: form.date,
      value: Number(form.value),
    });
    if (error) {
      setError("No se pudo guardar el registro.");
      return;
    }
    setForm((f) => ({ ...f, value: "" }));
    router.refresh();
  }

  const withData = defs.filter((d) =>
    metrics.some((m) => m.metric_id === d.id)
  );

  return (
    <section className="space-y-4 rounded-xl border border-border p-4">
      <h2 className="text-sm font-medium opacity-60">Métricas y evolución</h2>

      {canEdit && defs.length > 0 && (
        <form onSubmit={add} className="flex flex-wrap items-center gap-2">
          <select
            value={form.metric_id}
            onChange={(e) =>
              setForm((f) => ({ ...f, metric_id: e.target.value }))
            }
            className={inputCls}
          >
            {defs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
                {d.unit && ` (${d.unit})`}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={form.date}
            onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
            className={inputCls}
          />
          <input
            type="number"
            step="any"
            required
            placeholder="Valor"
            value={form.value}
            onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))}
            className={`${inputCls} w-24`}
          />
          <button
            type="submit"
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
          >
            Registrar
          </button>
        </form>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
      {!defs.length && (
        <p className="text-sm opacity-60">
          No hay métricas definidas todavía.
        </p>
      )}

      {withData.map((d) => {
        const points = metrics
          .filter((m) => m.metric_id === d.id)
          .map((m) => ({ date: m.date, value: Number(m.value) }));
        return (
          <div key={d.id}>
            <p className="mb-1 text-sm font-medium">
              {d.name}
              {d.unit && <span className="opacity-50"> · {d.unit}</span>}
            </p>
            {points.length >= 2 ? (
              <MetricChart points={points} unit={d.unit} />
            ) : (
              <p className="text-xs opacity-50">
                {points[0].value} {d.unit} — un solo registro, la gráfica
                aparece con el segundo.
              </p>
            )}
          </div>
        );
      })}
    </section>
  );
}
