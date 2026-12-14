"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Client } from "@/lib/types";
import { ACTIVITY_LEVELS, energyTarget, readEnergyProfile } from "@/lib/nutrition";
import { Salad } from "lucide-react";
import { Panel } from "@/components/panel";

const inputCls =
  "w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none";

// Datos estables con los que se calculan las kcal del plan. Sin esto, Nutri AI
// no genera: antes se los inventaba el modelo.
export function PerfilNutricional({
  client,
  weightKg,
}: {
  client: Client;
  /** Último peso registrado en métricas; null si el cliente no tiene ninguno */
  weightKg: number | null;
}) {
  const router = useRouter();
  const [fields, setFields] = useState({
    sex: client.sex ?? "",
    birth_date: client.birth_date ?? "",
    height_cm: client.height_cm != null ? String(client.height_cm) : "",
    activity_level: client.activity_level ?? "",
    food_restrictions: client.food_restrictions,
    food_preferences: client.food_preferences,
  });
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const perfil = readEnergyProfile({
    sex: fields.sex || null,
    birth_date: fields.birth_date || null,
    height_cm: fields.height_cm ? Number(fields.height_cm) : null,
    activity_level: fields.activity_level || null,
    weightKg,
  });
  const gasto = perfil.ok ? energyTarget(perfil.profile, 0) : null;

  async function save() {
    setError(null);
    setSaved(false);
    const { error } = await createClient()
      .from("clients")
      .update({
        sex: fields.sex || null,
        birth_date: fields.birth_date || null,
        height_cm: fields.height_cm ? Number(fields.height_cm) : null,
        activity_level: fields.activity_level || null,
        food_restrictions: fields.food_restrictions,
        food_preferences: fields.food_preferences,
      })
      .eq("id", client.id);
    if (error) {
      setError("No se pudo guardar.");
      return;
    }
    setSaved(true);
    router.refresh();
  }

  return (
    <Panel icon={Salad} title="Perfil nutricional" bodyClassName="space-y-3">
      <p className="text-sm text-muted">
        Con esto se calculan las calorías del plan. El peso se coge de la última
        métrica registrada.
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm">
          <span className="text-xs opacity-60">Sexo</span>
          <select
            value={fields.sex}
            onChange={(e) => setFields({ ...fields, sex: e.target.value })}
            className={inputCls}
          >
            <option value="">Sin indicar</option>
            <option value="hombre">Hombre</option>
            <option value="mujer">Mujer</option>
          </select>
        </label>

        <label className="block space-y-1 text-sm">
          <span className="text-xs opacity-60">Fecha de nacimiento</span>
          <input
            type="date"
            value={fields.birth_date}
            onChange={(e) => setFields({ ...fields, birth_date: e.target.value })}
            className={inputCls}
          />
        </label>

        <label className="block space-y-1 text-sm">
          <span className="text-xs opacity-60">Altura (cm)</span>
          <input
            type="number"
            min={100}
            max={259}
            step="0.5"
            value={fields.height_cm}
            onChange={(e) => setFields({ ...fields, height_cm: e.target.value })}
            className={inputCls}
          />
        </label>

        <label className="block space-y-1 text-sm">
          <span className="text-xs opacity-60">Nivel de actividad</span>
          <select
            value={fields.activity_level}
            onChange={(e) =>
              setFields({ ...fields, activity_level: e.target.value })
            }
            className={inputCls}
          >
            <option value="">Sin indicar</option>
            {ACTIVITY_LEVELS.map((a) => (
              <option key={a.key} value={a.key}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block space-y-1 text-sm">
        <span className="text-xs opacity-60">
          Alergias e intolerancias (nunca aparecerán en un plan)
        </span>
        <textarea
          rows={2}
          value={fields.food_restrictions}
          onChange={(e) =>
            setFields({ ...fields, food_restrictions: e.target.value })
          }
          placeholder="Ej. intolerancia a la lactosa, alergia a los frutos secos"
          className={inputCls}
        />
      </label>

      <label className="block space-y-1 text-sm">
        <span className="text-xs opacity-60">Gustos y preferencias</span>
        <textarea
          rows={2}
          value={fields.food_preferences}
          onChange={(e) =>
            setFields({ ...fields, food_preferences: e.target.value })
          }
          placeholder="Ej. no le gusta el pescado azul, desayuna siempre salado, come fuera de casa entre semana"
          className={inputCls}
        />
      </label>

      <p className="text-sm opacity-70">
        {gasto
          ? `Gasto estimado: ${gasto.tdee} kcal/día (basal ${gasto.bmr}). Peso usado: ${weightKg} kg.`
          : `Faltan datos para calcular las calorías: ${perfil.ok ? "" : perfil.missing.join(", ")}.`}
      </p>
      {error && <p className="text-sm text-danger">{error}</p>}
      {saved && <p className="text-sm text-success">Guardado ✓</p>}
      <button
        onClick={save}
        className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
      >
        Guardar perfil
      </button>
    </Panel>
  );
}
