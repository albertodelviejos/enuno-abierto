"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import type { MealPlan } from "@/lib/types";
import { WEEKDAY_NAMES } from "@/lib/nutrition";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

type ClientRef = { id: string; full_name: string };

// Copia profunda de un plan (plan -> días -> comidas -> alternativas).
// Asignar una plantilla a un cliente = copiarla con client_id: así editar el
// plan del cliente nunca toca la plantilla original.
// La copia la hace duplicate_meal_plan() en la base, en una sola transacción:
// o se copia el plan entero o no se crea nada (antes eran decenas de peticiones
// y un fallo a mitad dejaba un plan a medio copiar).
export async function deepCopyPlan(
  planId: string,
  overrides: { name?: string; client_id?: string | null }
): Promise<string> {
  const { data, error } = await createClient().rpc("duplicate_meal_plan", {
    p_plan: planId,
    p_name: overrides.name ?? null,
    p_client: overrides.client_id ?? null,
  });
  if (error || !data) throw new Error(error?.message ?? "Error al copiar");
  return data;
}

export function MealPlansList({
  plans,
  clients,
}: {
  plans: MealPlan[];
  clients: ClientRef[];
}) {
  const router = useRouter();
  const [fields, setFields] = useState({ name: "", client_id: "" });
  const [assigning, setAssigning] = useState<string | null>(null); // plan en asignación
  const [assignClient, setAssignClient] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clientName = new Map(clients.map((c) => [c.id, c.full_name]));

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("meal_plans")
      .insert({ name: fields.name, client_id: fields.client_id || null })
      .select("id")
      .single();
    if (error) {
      setError(error.message);
      return;
    }
    // el plan nace como menú semanal: 7 días Lunes..Domingo listos para editar
    const { error: daysError } = await supabase.from("meal_plan_days").insert(
      WEEKDAY_NAMES.map((name, i) => ({
        plan_id: data.id,
        day_index: i + 1,
        name,
      }))
    );
    if (daysError) {
      // el plan existe, sin días: se queda en la lista y se dice en vez de abrirlo vacío
      setError("El plan se ha creado, pero sin sus días. Ábrelo y añádelos.");
      router.refresh();
      return;
    }
    router.push(`/nutricion/planes/${data.id}`);
  }

  async function duplicate(p: MealPlan) {
    setBusy(true);
    setError(null);
    try {
      const id = await deepCopyPlan(p.id, {
        name: `${p.name} (copia)`,
        client_id: p.client_id,
      });
      router.push(`/nutricion/planes/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al duplicar");
    } finally {
      setBusy(false);
    }
  }

  async function assign(p: MealPlan) {
    if (!assignClient) return;
    setBusy(true);
    setError(null);
    try {
      const id = await deepCopyPlan(p.id, {
        name: p.name,
        client_id: assignClient,
      });
      setAssigning(null);
      setAssignClient("");
      router.push(`/nutricion/planes/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al asignar");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setError(null);
    await createClient().from("meal_plans").delete().eq("id", id);
    router.refresh();
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-medium">Planes nutricionales</h2>
        <p className="text-sm opacity-60">
          Menús por día y comida con objetivo de kcal y macros. Las plantillas
          se asignan a clientes como copia editable.
        </p>
      </div>

      <form onSubmit={create} className="flex flex-wrap gap-2">
        <input
          required
          placeholder="Nombre (p. ej. Definición 1.800 kcal)"
          value={fields.name}
          onChange={(e) => setFields((f) => ({ ...f, name: e.target.value }))}
          className={`${inputCls} flex-1 min-w-52`}
        />
        <select
          value={fields.client_id}
          onChange={(e) =>
            setFields((f) => ({ ...f, client_id: e.target.value }))
          }
          className={inputCls}
        >
          <option value="">Plantilla (sin cliente)</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.full_name}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          Crear y editar
        </button>
      </form>
      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="grid gap-1.5">
        {plans.map((p) => (
          <div
            key={p.id}
            className="rounded-lg border border-border px-3 py-2 text-sm"
          >
            <div className="flex items-center gap-3">
              <Link
                href={`/nutricion/planes/${p.id}`}
                className="flex-1 hover:underline"
              >
                <span className="font-medium">{p.name}</span>
                <span className="opacity-60">
                  {" "}
                  ·{" "}
                  {p.client_id
                    ? clientName.get(p.client_id) ?? "Cliente"
                    : "Plantilla"}
                  {p.target_kcal ? ` · ${p.target_kcal} kcal` : ""}
                  {!p.active && " · inactivo"}
                </span>
              </Link>
              <button
                onClick={() =>
                  setAssigning((a) => (a === p.id ? null : p.id))
                }
                disabled={busy}
                className="text-xs opacity-40 hover:opacity-100"
              >
                Asignar
              </button>
              <button
                onClick={() => duplicate(p)}
                disabled={busy}
                className="text-xs opacity-40 hover:opacity-100"
              >
                Duplicar
              </button>
              <button
                onClick={() => remove(p.id)}
                disabled={busy}
                className="text-xs opacity-40 hover:opacity-100"
              >
                Eliminar
              </button>
            </div>
            {assigning === p.id && (
              <div className="mt-2 flex gap-2">
                <select
                  value={assignClient}
                  onChange={(e) => setAssignClient(e.target.value)}
                  className={`${inputCls} flex-1`}
                >
                  <option value="">Elige cliente…</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => assign(p)}
                  disabled={busy || !assignClient}
                  className="rounded-button bg-action px-3 py-1.5 text-xs font-medium text-action-ink disabled:opacity-50"
                >
                  {busy ? "Copiando…" : "Asignar copia"}
                </button>
              </div>
            )}
          </div>
        ))}
        {!plans.length && (
          <p className="text-sm opacity-60">Aún no hay planes.</p>
        )}
      </div>
    </section>
  );
}
