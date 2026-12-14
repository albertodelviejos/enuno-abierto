"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";

const inputCls =
  "w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none";

const FIELDS: { key: string; label: string; long?: boolean; group: string }[] = [
  { key: "headline", label: "Titular", group: "Landing de agendado" },
  { key: "subheadline", label: "Subtitular", group: "Landing de agendado" },
  { key: "video_url", label: "Video (URL)", group: "Landing de agendado" },
  { key: "prep", label: "Cómo prepararte para la llamada", long: true, group: "Confirmación de cita" },
  { key: "cancel_policy", label: "Política de cancelación", long: true, group: "Confirmación de cita" },
  { key: "contact", label: "Contacto", group: "Confirmación de cita" },
  { key: "contract", label: "Texto legal del contrato", long: true, group: "Onboarding" },
];

// LIB-05: edición del contenido de las landings (solo admin — lo impone RLS)
export function LandingsManager({ data }: { data: Record<string, string> }) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(FIELDS.map((f) => [f.key, data[f.key] ?? ""]))
  );
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    setSaved(false);
    const { error } = await createClient()
      .from("landing_config")
      .update({ data: { ...data, ...values } });
    if (error) {
      setError("No se pudo guardar (¿eres admin?).");
      return;
    }
    setSaved(true);
    router.refresh();
  }

  const groups = [...new Set(FIELDS.map((f) => f.group))];

  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-medium">Landings</h2>
        <p className="text-sm opacity-60">
          Textos de las páginas públicas: agendado, confirmación y contrato.
        </p>
      </div>
      {groups.map((g) => (
        <div key={g} className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide opacity-50">
            {g}
          </p>
          {FIELDS.filter((f) => f.group === g).map((f) => (
            <label key={f.key} className="block space-y-1 text-sm">
              <span className="text-xs opacity-60">{f.label}</span>
              {f.long ? (
                <textarea
                  rows={4}
                  value={values[f.key]}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, [f.key]: e.target.value }))
                  }
                  className={inputCls}
                />
              ) : (
                <input
                  value={values[f.key]}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, [f.key]: e.target.value }))
                  }
                  className={inputCls}
                />
              )}
            </label>
          ))}
        </div>
      ))}
      {error && <p className="text-sm text-danger">{error}</p>}
      {saved && <p className="text-sm text-success">Guardado ✓</p>}
      <button
        onClick={save}
        className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
      >
        Guardar landings
      </button>
    </section>
  );
}
