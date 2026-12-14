import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import type { PlanCheckpoint, PlanPaymentOption } from "@/lib/types";
import { PlansManager } from "@/components/plans-manager";


export default async function ProgramasPage() {
  const { role } = await requireStaff();
  const supabase = await createClient();
  const [
    { data: plans },
    { data: checkpointRows },
    { data: forms },
    { data: assignedRows },
    { data: optionRows },
  ] = await Promise.all([
    supabase.from("plans").select("*").order("name"),
    supabase.from("plan_checkpoints").select("*").order("position"),
    supabase.from("forms").select("id, name").eq("active", true).order("name"),
    supabase
      .from("clients")
      .select("plan_id")
      .not("plan_id", "is", null)
      .is("archived_at", null),
    supabase.from("plan_payment_options").select("*").order("created_at"),
  ]);

  const assignedCounts: Record<string, number> = {};
  for (const r of (assignedRows as { plan_id: string }[]) ?? []) {
    assignedCounts[r.plan_id] = (assignedCounts[r.plan_id] ?? 0) + 1;
  }

  const paymentOptions: Record<string, PlanPaymentOption[]> = {};
  for (const o of optionRows ?? []) {
    (paymentOptions[o.plan_id] ??= []).push(o);
  }

  const checkpoints: Record<string, PlanCheckpoint[]> = {};
  for (const cp of (checkpointRows as PlanCheckpoint[]) ?? []) {
    (checkpoints[cp.plan_id] ??= []).push(cp);
  }

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-xl font-semibold">Programas</h1>
      <p className="text-sm opacity-60">
        Catálogo de programas estándar. Al vender o renovar se elige uno y el
        importe y la duración se rellenan solos. El seguimiento de cada
        programa es la pauta que rellenan todos sus clientes.
      </p>
      <PlansManager
        plans={plans ?? []}
        checkpoints={checkpoints}
        paymentOptions={paymentOptions}
        forms={forms ?? []}
        assignedCounts={assignedCounts}
        canEdit={role === "admin"}
      />
    </div>
  );
}
