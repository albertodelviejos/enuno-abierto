import { createClient } from "@/lib/supabase/server";
import type { AppForm } from "@/lib/types";
import { FormsManager } from "@/components/forms-manager";

export default async function FormulariosPage() {
  const supabase = await createClient();
  const [{ data: forms }, { data: subRows }] = await Promise.all([
    supabase.from("forms").select("*").order("created_at"),
    supabase.from("form_submissions").select("form_id"),
  ]);

  const submissionCounts: Record<string, number> = {};
  for (const s of subRows ?? []) {
    submissionCounts[s.form_id] = (submissionCounts[s.form_id] ?? 0) + 1;
  }

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-xl font-semibold">Formularios</h1>
      <p className="text-sm opacity-60">
        Onboarding, check-ins y formularios propios. El cliente los rellena
        desde su app (pestaña Progreso) y las respuestas aparecen en su ficha.
      </p>
      <FormsManager
        forms={(forms as AppForm[]) ?? []}
        submissionCounts={submissionCounts}
      />
    </div>
  );
}
