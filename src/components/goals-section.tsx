"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CheckinGoalValue, ClientCheckin, ClientGoal } from "@/lib/types";
import { Target } from "lucide-react";
import { Panel } from "@/components/panel";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

const num = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });

type ChartPoint = { label: string; value: number };

// Línea de evolución por objetivo: una serie, meta como referencia
// discontinua, marcadores con tooltip nativo y última medición etiquetada.
function GoalChart({ goal, points }: { goal: ClientGoal; points: ChartPoint[] }) {
  const W = 300;
  const H = 84;
  const PAD = { top: 14, right: 44, bottom: 8, left: 8 };
  const values = [...points.map((p) => p.value), goal.target_value];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (i: number) =>
    PAD.left + (i * (W - PAD.left - PAD.right)) / Math.max(1, points.length - 1);
  const y = (v: number) =>
    PAD.top + ((max - v) * (H - PAD.top - PAD.bottom)) / span;
  const yTarget = y(goal.target_value);
  const last = points[points.length - 1];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full"
      role="img"
      aria-label={`Evolución de ${goal.name}: de ${num.format(goal.start_value)} a ${num.format(last.value)}, meta ${num.format(goal.target_value)} ${goal.unit}`}
    >
      <line
        x1={PAD.left}
        x2={W - PAD.right}
        y1={yTarget}
        y2={yTarget}
        strokeDasharray="4 3"
        className="stroke-black/25 dark:stroke-white/25"
        strokeWidth="1"
      />
      <text
        x={W - PAD.right + 4}
        y={yTarget + 3}
        fontSize="9"
        className="fill-black/50 dark:fill-white/50"
      >
        meta {num.format(goal.target_value)}
      </text>
      <polyline
        fill="none"
        points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")}
        className="stroke-accent"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {points.map((p, i) => (
        <g key={i}>
          <circle
            cx={x(i)}
            cy={y(p.value)}
            r="3"
            className="fill-accent stroke-background"
            strokeWidth="1.5"
          />
          <circle cx={x(i)} cy={y(p.value)} r="9" fill="transparent">
            <title>{`${p.label}: ${num.format(p.value)} ${goal.unit}`}</title>
          </circle>
        </g>
      ))}
      <text
        x={x(points.length - 1)}
        y={y(last.value) - 6}
        textAnchor="end"
        fontSize="9"
        className="fill-black/70 dark:fill-white/70"
      >
        {num.format(last.value)}
      </text>
    </svg>
  );
}

export function GoalsSection({
  clientId,
  goals,
  checkins,
  goalValues,
  canEdit,
}: {
  clientId: string;
  goals: ClientGoal[];
  checkins: ClientCheckin[];
  goalValues: CheckinGoalValue[];
  canEdit: boolean;
}) {
  const dateByCheckin = Object.fromEntries(checkins.map((c) => [c.id, c.date]));
  function seriesFor(g: ClientGoal): ChartPoint[] {
    const measured = goalValues
      .filter((v) => v.goal_id === g.id && dateByCheckin[v.checkin_id])
      .map((v) => ({ date: dateByCheckin[v.checkin_id], value: v.value }))
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((p) => ({
        label: new Date(p.date).toLocaleDateString("es-ES", {
          day: "numeric",
          month: "short",
        }),
        value: p.value,
      }));
    return [{ label: "Inicio", value: g.start_value }, ...measured];
  }
  const router = useRouter();
  const empty = { name: "", unit: "", start_value: "", target_value: "" };
  const [fields, setFields] = useState(empty);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [currentDraft, setCurrentDraft] = useState("");

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await createClient().from("client_goals").insert({
      client_id: clientId,
      name: fields.name,
      unit: fields.unit,
      start_value: Number(fields.start_value),
      target_value: Number(fields.target_value),
    });
    if (error) {
      setError(error.message);
      return;
    }
    setFields(empty);
    router.refresh();
  }

  async function saveCurrent(id: string) {
    await createClient()
      .from("client_goals")
      .update({ current_value: currentDraft === "" ? null : Number(currentDraft) })
      .eq("id", id);
    setEditingId(null);
    router.refresh();
  }

  async function remove(g: ClientGoal) {
    if (!window.confirm(`¿Eliminar el objetivo «${g.name}»?`)) return;
    await createClient().from("client_goals").delete().eq("id", g.id);
    router.refresh();
  }

  return (
    <Panel icon={Target} title="Objetivos medibles" bodyClassName="space-y-3">

      {canEdit && (
        <form onSubmit={add} className="flex flex-wrap items-end gap-2 text-sm">
          <label className="flex-1 min-w-36 space-y-1">
            <span className="text-xs opacity-60">Objetivo</span>
            <input
              required
              placeholder="p. ej. Peso, Cintura, Dominadas"
              value={fields.name}
              onChange={(e) => setFields((f) => ({ ...f, name: e.target.value }))}
              className={`${inputCls} w-full`}
            />
          </label>
          <label className="w-20 space-y-1">
            <span className="text-xs opacity-60">Unidad</span>
            <input
              placeholder="kg"
              value={fields.unit}
              onChange={(e) => setFields((f) => ({ ...f, unit: e.target.value }))}
              className={`${inputCls} w-full`}
            />
          </label>
          <label className="w-24 space-y-1">
            <span className="text-xs opacity-60">Valor inicial</span>
            <input
              required
              type="number"
              step="0.01"
              value={fields.start_value}
              onChange={(e) =>
                setFields((f) => ({ ...f, start_value: e.target.value }))
              }
              className={`${inputCls} w-full`}
            />
          </label>
          <label className="w-24 space-y-1">
            <span className="text-xs opacity-60">Valor objetivo</span>
            <input
              required
              type="number"
              step="0.01"
              value={fields.target_value}
              onChange={(e) =>
                setFields((f) => ({ ...f, target_value: e.target.value }))
              }
              className={`${inputCls} w-full`}
            />
          </label>
          <button
            type="submit"
            className="rounded-button bg-action px-4 py-1.5 text-sm font-medium text-action-ink"
          >
            Añadir objetivo
          </button>
          {error && <p className="w-full text-sm text-danger">{error}</p>}
        </form>
      )}

      <div className="grid gap-1.5 text-sm">
        {goals.map((g) => {
          const pct = g.progress_pct;
          const done = pct != null && pct >= 100;
          return (
            <div
              key={g.id}
              className="space-y-1.5 rounded-lg border border-border px-3 py-2"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex-1 font-medium">{g.name}</span>
                <span className="tabular-nums opacity-70">
                  {num.format(g.start_value)}
                  {g.current_value != null && (
                    <> → <b className="opacity-100">{num.format(g.current_value)}</b></>
                  )}{" "}
                  · meta {num.format(g.target_value)} {g.unit}
                </span>
                {pct != null && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      done
                        ? "bg-success-wash border border-success/30 text-success-ink"
                        : "bg-surface"
                    }`}
                  >
                    {done ? "Conseguido ✓" : `${pct}%`}
                  </span>
                )}
                {canEdit && editingId !== g.id && (
                  <button
                    onClick={() => {
                      setEditingId(g.id);
                      setCurrentDraft(g.current_value?.toString() ?? "");
                    }}
                    className="text-xs opacity-60 hover:opacity-100"
                  >
                    Actualizar
                  </button>
                )}
                {canEdit && (
                  <button
                    onClick={() => remove(g)}
                    className="text-xs opacity-60 hover:opacity-100"
                  >
                    Eliminar
                  </button>
                )}
              </div>
              {pct != null && (
                <div className="h-1.5 overflow-hidden rounded-full bg-surface">
                  <div
                    className={`h-full rounded-full ${done ? "bg-success" : "bg-accent"}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
              {(() => {
                const series = seriesFor(g);
                return series.length >= 2 ? (
                  <GoalChart goal={g} points={series} />
                ) : null;
              })()}
              {canEdit && editingId === g.id && (
                <div className="flex flex-wrap items-end gap-2">
                  <label className="w-28 space-y-1">
                    <span className="text-xs opacity-60">Valor actual</span>
                    <input
                      type="number"
                      step="0.01"
                      autoFocus
                      value={currentDraft}
                      onChange={(e) => setCurrentDraft(e.target.value)}
                      className={`${inputCls} w-full`}
                    />
                  </label>
                  <button
                    onClick={() => saveCurrent(g.id)}
                    className="rounded-button bg-action px-3 py-1.5 text-xs font-medium text-action-ink"
                  >
                    Guardar
                  </button>
                  <button
                    onClick={() => setEditingId(null)}
                    className="pb-1.5 text-xs opacity-60 hover:opacity-100"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {goals.length === 0 && (
          <p className="text-sm opacity-60">
            Sin objetivos medibles. Añade el primero: de dónde parte el cliente
            y a dónde quiere llegar.
          </p>
        )}
      </div>
    </Panel>
  );
}
