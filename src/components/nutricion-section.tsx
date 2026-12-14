"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import type { MealPlan } from "@/lib/types";
import { deepCopyPlan } from "@/components/meal-plans-list";
import { Apple } from "lucide-react";
import { Panel } from "@/components/panel";

const inputCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none";

export function NutricionSection({
  clientId,
  templates,
  assigned,
}: {
  clientId: string;
  templates: MealPlan[];
  assigned: MealPlan[];
}) {
  const router = useRouter();
  const [planId, setPlanId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function assign() {
    if (!planId) return;
    setBusy(true);
    setError(null);
    try {
      const tpl = templates.find((t) => t.id === planId);
      const id = await deepCopyPlan(planId, {
        name: tpl?.name,
        client_id: clientId,
      });
      router.push(`/nutricion/planes/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al asignar");
      setBusy(false);
    }
  }

  return (
    <Panel icon={Apple} title="Nutrición" bodyClassName="space-y-3">
      {assigned.length > 0 ? (
        <div className="flex flex-wrap gap-2 text-xs">
          {assigned.map((p) => (
            <Link
              key={p.id}
              href={`/nutricion/planes/${p.id}`}
              className="rounded-full border border-border  px-2.5 py-1 hover:border-accent"
            >
              {p.name}
              {p.target_kcal ? (
                <span className="opacity-50"> · {p.target_kcal} kcal</span>
              ) : null}
            </Link>
          ))}
        </div>
      ) : (
        <p className="text-sm opacity-60">Sin plan nutricional asignado.</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={planId}
          onChange={(e) => setPlanId(e.target.value)}
          className={`${inputCls} flex-1 min-w-44`}
        >
          <option value="">Asignar plan del catálogo…</option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <button
          onClick={assign}
          disabled={busy || !planId}
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-50"
        >
          {busy ? "Asignando…" : "Asignar"}
        </button>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
    </Panel>
  );
}
