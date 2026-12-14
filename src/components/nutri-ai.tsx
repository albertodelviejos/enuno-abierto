"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Bot } from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

type ClientRef = { id: string; full_name: string };

// NUT-06: generación de un plan nutricional con IA. El resultado se guarda
// como plan (plantilla o asignado) y se abre en el editor: siempre editable,
// nunca llega directo al cliente sin pasar por el coach.
export function NutriAi({ clients }: { clients: ClientRef[] }) {
  const router = useRouter();
  const [form, setForm] = useState({
    objetivo: "",
    kcal: "",
    ajuste_pct: "-20",
    dias: "7",
    restricciones: "",
    preferencias: "",
    client_id: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ia/nutricion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          objetivo: form.objetivo,
          kcal: Number(form.kcal) || null,
          ajuste_pct: Number(form.ajuste_pct),
          dias: Number(form.dias),
          restricciones: form.restricciones,
          preferencias: form.preferencias,
          client_id: form.client_id || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.plan_id) {
        const falta = (data.missing as string[] | undefined)?.join(", ");
        throw new Error(
          data.error === "no_api_key"
            ? "Falta configurar la clave de IA."
            : data.error === "missing_profile"
              ? `Faltan datos en la ficha del cliente para calcular las calorías: ${falta}. Complétalos en su perfil nutricional o escribe las kcal a mano.`
              : data.error === "missing_kcal"
                ? "Sin cliente seleccionado hay que indicar las kcal/día."
                : data.error === "client_not_found"
                  ? "No se encuentra ese cliente."
                  : data.error === "quota"
                    ? "Has llegado al límite diario de usos de la IA. Vuelve a intentarlo mañana."
                    : data.error === "too_large"
                      ? "Algún texto es demasiado largo. Recórtalo y vuelve a probar."
                      : "La IA no pudo generar el plan; prueba otra vez."
        );
      }
      router.push(`/nutricion/planes/${data.plan_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error inesperado");
      setLoading(false);
    }
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-medium"><Bot className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Nutri AI</h2>
        <p className="text-sm opacity-60">
          Genera un plan (día o semana) desde parámetros. Si eliges cliente,
          coge su perfil nutricional y calcula las calorías; lo que escribas
          aquí se suma a lo que ya tenga en la ficha. Se guarda como plan
          editable para que lo revises antes de asignarlo.
        </p>
      </div>
      <form onSubmit={generate} className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <input
            required
            placeholder="Objetivo (perder grasa, ganar músculo…)"
            value={form.objetivo}
            onChange={(e) =>
              setForm((f) => ({ ...f, objetivo: e.target.value }))
            }
            className={`${inputCls} flex-1 min-w-52`}
          />
          <input
            type="number"
            min="800"
            placeholder="kcal/día (se calcula)"
            value={form.kcal}
            onChange={(e) => setForm((f) => ({ ...f, kcal: e.target.value }))}
            className={`${inputCls} w-40`}
          />
          <select
            value={form.ajuste_pct}
            onChange={(e) =>
              setForm((f) => ({ ...f, ajuste_pct: e.target.value }))
            }
            disabled={Boolean(form.kcal)}
            title="Ajuste sobre el gasto calculado. Se ignora si escribes las kcal a mano."
            className={`${inputCls} disabled:opacity-40`}
          >
            <option value="-25">Déficit fuerte (−25 %)</option>
            <option value="-20">Déficit moderado (−20 %)</option>
            <option value="-10">Déficit suave (−10 %)</option>
            <option value="0">Mantenimiento</option>
            <option value="10">Superávit (+10 %)</option>
          </select>
          <select
            value={form.dias}
            onChange={(e) => setForm((f) => ({ ...f, dias: e.target.value }))}
            className={inputCls}
          >
            <option value="7">Semana (7 días)</option>
            <option value="1">Un día</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            placeholder="Restricciones y alergias (lactosa, frutos secos…)"
            value={form.restricciones}
            onChange={(e) =>
              setForm((f) => ({ ...f, restricciones: e.target.value }))
            }
            className={`${inputCls} flex-1 min-w-52`}
          />
          <input
            placeholder="Preferencias (sin pescado azul, 4 comidas…)"
            value={form.preferencias}
            onChange={(e) =>
              setForm((f) => ({ ...f, preferencias: e.target.value }))
            }
            className={`${inputCls} flex-1 min-w-52`}
          />
          <select
            value={form.client_id}
            onChange={(e) =>
              setForm((f) => ({ ...f, client_id: e.target.value }))
            }
            className={inputCls}
          >
            <option value="">Guardar como plantilla</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                Para {c.full_name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={loading}
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-50"
          >
            {loading ? "Generando… (1-2 min)" : "Generar plan"}
          </button>
          {error && <p className="text-sm text-danger">{error}</p>}
        </div>
      </form>
    </section>
  );
}
