"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { AppForm } from "@/lib/types";

const KIND_LABELS: Record<string, string> = {
  onboarding: "Onboarding",
  checkin: "Check-in",
  pre_optimizacion: "Pre-optimización",
  pre_renovacion: "Pre-renovación",
  custom: "Personalizado",
};

export function FormsManager({
  forms,
  submissionCounts = {},
}: {
  forms: AppForm[];
  submissionCounts?: Record<string, number>;
}) {
  const router = useRouter();

  async function duplicateForm(f: AppForm) {
    await createClient().from("forms").insert({
      name: `${f.name} (copia)`,
      // solo puede haber un onboarding; las copias nacen como personalizado
      kind: f.kind === "onboarding" ? "custom" : f.kind,
      fields: f.fields,
    });
    router.refresh();
  }

  async function toggleActive(f: AppForm) {
    await createClient()
      .from("forms")
      .update({ active: !f.active })
      .eq("id", f.id);
    router.refresh();
  }

  // Añadir/quitar el formulario de la sección "Tu Progreso" de la app de cliente
  async function toggleProgress(f: AppForm) {
    await createClient()
      .from("forms")
      .update({ in_progress: !f.in_progress })
      .eq("id", f.id);
    router.refresh();
  }

  async function removeForm(f: AppForm) {
    const n = submissionCounts[f.id] ?? 0;
    const base = n
      ? `«${f.name}» tiene ${n} respuesta${n === 1 ? "" : "s"} de clientes que se borrarán con él.`
      : `¿Eliminar el formulario «${f.name}»?`;
    const msg = `${base} Si está en la estructura de algún programa, ese punto también se eliminará. ¿Continuar?`;
    if (!window.confirm(msg)) return;
    await createClient().from("forms").delete().eq("id", f.id);
    router.refresh();
  }

  return (
    <section className="space-y-3">
      <Link
        href="/formularios/nuevo"
        className="inline-block rounded-button bg-action px-4 py-1.5 text-sm font-medium text-action-ink"
      >
        + Crear formulario
      </Link>

      <div className="grid gap-2">
        {forms.map((f) => (
          <div
            key={f.id}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-3 text-sm"
          >
            <Link
              href={`/formularios/${f.id}`}
              className={`flex-1 min-w-40 font-medium hover:underline ${
                f.active ? "" : "opacity-50"
              }`}
            >
              {f.name}
            </Link>
            <span className="rounded-full bg-surface px-2 py-0.5 text-xs">
              {KIND_LABELS[f.kind] ?? f.kind}
            </span>
            {f.in_progress && (
              <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent-strong">
                En Progreso
              </span>
            )}
            {!f.active && (
              <span className="rounded-full bg-warning-wash border border-warning/30 px-2 py-0.5 text-xs text-warning-ink">
                Inactivo
              </span>
            )}
            <span className="text-xs opacity-50">
              {f.fields.length} campos · {submissionCounts[f.id] ?? 0} respuestas
            </span>
            <button
              onClick={() => toggleActive(f)}
              className="text-xs opacity-60 hover:opacity-100"
            >
              {f.active ? "Desactivar" : "Activar"}
            </button>
            <button
              onClick={() => toggleProgress(f)}
              className="text-xs opacity-60 hover:opacity-100"
            >
              {f.in_progress ? "Quitar de Progreso" : "Añadir a Progreso"}
            </button>
            <button
              onClick={() => duplicateForm(f)}
              className="text-xs opacity-60 hover:opacity-100"
            >
              Duplicar
            </button>
            <button
              onClick={() => removeForm(f)}
              className="text-xs opacity-60 hover:opacity-100"
            >
              Eliminar
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
