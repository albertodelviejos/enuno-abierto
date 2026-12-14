"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AiRule } from "@/lib/types";
import { X } from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none";

// Brief + reglas que se inyectan en los prompts de un ámbito (CNT-03/04 para
// contenido, NUT-06 para nutrición). El brief es prosa larga (voz, filosofía,
// a quién hablamos) y vive en landing_config.data; las reglas son frases
// sueltas activables una a una y viven en ai_rules, separadas por scope.
export function AiRulesSettings({
  scope,
  briefKey,
  title,
  description,
  briefLabel,
  briefPlaceholder,
  rulePlaceholder,
  data,
  rules,
}: {
  scope: "contenido" | "nutricion";
  briefKey: string;
  title: string;
  description: string;
  briefLabel: string;
  briefPlaceholder: string;
  rulePlaceholder: string;
  data: Record<string, unknown>;
  rules: AiRule[];
}) {
  const router = useRouter();
  const [brief, setBrief] = useState((data[briefKey] as string) ?? "");
  const [newRule, setNewRule] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function saveBrief() {
    setError(null);
    setSaved(false);
    const { error } = await createClient().rpc("set_landing_data_key", {
      p_key: briefKey,
      p_value: brief,
    });
    if (error) {
      setError("No se pudo guardar (el brief lo edita el admin).");
      return;
    }
    setSaved(true);
  }

  async function addRule(e: React.FormEvent) {
    e.preventDefault();
    await createClient().from("ai_rules").insert({ rule: newRule, scope });
    setNewRule("");
    router.refresh();
  }

  async function toggleRule(r: AiRule) {
    await createClient()
      .from("ai_rules")
      .update({ active: !r.active })
      .eq("id", r.id);
    router.refresh();
  }

  async function removeRule(id: number) {
    await createClient().from("ai_rules").delete().eq("id", id);
    router.refresh();
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-medium">{title}</h2>
        <p className="text-sm opacity-60">{description}</p>
      </div>

      <label className="block space-y-1 text-sm">
        <span className="text-xs opacity-60">{briefLabel}</span>
        <textarea
          rows={5}
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          placeholder={briefPlaceholder}
          className={`${inputCls} w-full`}
        />
      </label>
      {error && <p className="text-sm text-danger">{error}</p>}
      {saved && <p className="text-sm text-success">Guardado ✓</p>}
      <button
        onClick={saveBrief}
        className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
      >
        Guardar brief
      </button>

      <div className="space-y-2">
        <p className="text-xs font-medium opacity-60">
          Reglas aprendidas ({rules.filter((r) => r.active).length} activas)
        </p>
        <form onSubmit={addRule} className="flex gap-2">
          <input
            required
            placeholder={rulePlaceholder}
            value={newRule}
            onChange={(e) => setNewRule(e.target.value)}
            className={`${inputCls} flex-1 px-2 py-1.5`}
          />
          <button
            type="submit"
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
          >
            Añadir
          </button>
        </form>
        <div className="grid gap-1.5 text-sm">
          {rules.map((r) => (
            <div
              key={r.id}
              className={`flex items-center gap-2 rounded-lg border border-border px-3 py-2 ${
                r.active ? "" : "opacity-40"
              }`}
            >
              <span className="flex-1">{r.rule}</span>
              <button
                onClick={() => toggleRule(r)}
                className="text-xs opacity-60 hover:opacity-100"
              >
                {r.active ? "Desactivar" : "Activar"}
              </button>
              <button
                onClick={() => removeRule(r.id)}
                className="text-xs opacity-40 hover:opacity-100"
              >
                <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
