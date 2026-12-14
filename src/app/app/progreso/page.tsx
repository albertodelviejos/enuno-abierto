import { createClient } from "@/lib/supabase/server";
import { requireClient } from "@/lib/auth";
import type {
  AppForm,
  FormSubmission,
  ClientConstraint,
} from "@/lib/types";
import { MetricsSection } from "@/components/metrics-section";
import { ClientForms } from "@/components/client-forms";
import { CONSTRAINT_LABELS } from "@/components/constraints-section";
import { LogrosSection } from "@/components/logros-section";
import { FotosProgreso } from "@/components/fotos-progreso";
import { Ban, Info, Repeat } from "lucide-react";


export default async function MiProgresoPage() {
  // sin ficha de cliente en el negocio activo, a /app, que lo explica
  const { clientId } = await requireClient();
  const supabase = await createClient();

  const [
    { data: defs },
    { data: metrics },
    { data: constraints },
    { data: forms },
    { data: submissions },
    { data: exercises },
  ] = await Promise.all([
    supabase.from("metric_defs").select("*").order("name"),
    supabase
      .from("client_metrics")
      .select("*")
      .eq("client_id", clientId)
      .order("date"),
    supabase
      .from("client_constraints")
      .select("*")
      .eq("client_id", clientId)
      .eq("active", true),
    supabase
      .from("forms")
      .select("*")
      .eq("in_progress", true)
      .eq("active", true),
    supabase
      .from("form_submissions")
      .select("*")
      .eq("client_id", clientId)
      .order("created_at", { ascending: false }),
    supabase.from("exercises").select("*"),
  ]);

  // RET-04/05: logros desbloqueados y fotos de progreso
  const [{ data: achievementDefs }, { data: achievements }] =
    await Promise.all([
      supabase.from("achievement_defs").select("*").order("position"),
      supabase
        .from("client_achievements")
        .select("*")
        .eq("client_id", clientId),
    ]);

  const activeConstraints = (constraints as ClientConstraint[]) ?? [];
  const exName = (id: number | null) =>
    id === null
      ? "General"
      : (exercises ?? []).find((e) => e.id === id)?.name ?? "";

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Tu progreso</h1>

      <MetricsSection
        clientId={clientId}
        defs={defs ?? []}
        metrics={metrics ?? []}
      />

      {activeConstraints.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium opacity-60">Tus adaptaciones</h2>
          {activeConstraints.map((c) => (
            <div
              key={c.id}
              className="rounded-xl border border-border p-3 text-sm"
            >
              <p className="font-medium">
                {c.kind === "bloqueo" && <Ban className="inline h-4 w-4 shrink-0 align-[-3px] text-danger" aria-hidden="true" />}
                {c.kind === "adaptacion" && <Repeat className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />}
                {c.kind === "condicion" && <Info className="inline h-4 w-4 shrink-0 align-[-3px] text-accent" aria-hidden="true" />}
                 {CONSTRAINT_LABELS[c.kind]} — {exName(c.exercise_id)}
              </p>
              <p className="opacity-70">{c.note}</p>
            </div>
          ))}
        </section>
      )}

      <LogrosSection
        defs={achievementDefs ?? []}
        unlocked={achievements ?? []}
      />

      <FotosProgreso clientId={clientId} canUpload />

      <ClientForms
        clientId={clientId}
        forms={(forms as AppForm[]) ?? []}
        submissions={(submissions as FormSubmission[]) ?? []}
      />
    </div>
  );
}
