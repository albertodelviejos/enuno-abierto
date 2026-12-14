import { CheckinsSection } from "@/components/checkins-section";
import { ClientCalls } from "@/components/client-calls";
import { GoalsSection } from "@/components/goals-section";
import { createClient } from "@/lib/supabase/server";
import {
  getClientHeader,
  getClientForms,
  getGoalValues,
} from "@/lib/client-detail";
import { myAccountOrigin } from "@/lib/account-url-server";


export default async function ClienteSeguimientoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { c, cps, cks, goalsArr } = await getClientHeader(id);
  const { forms, formRequests, submissions } = await getClientForms(id);
  const goalValues = await getGoalValues(id);
  const appOrigin = await myAccountOrigin();

  const supabase = await createClient();
  const { data: calls } = await supabase
    .from("client_calls")
    .select("*")
    .eq("client_id", id)
    .order("date", { ascending: false });

  return (
    <div className="space-y-6">
      <CheckinsSection
        clientId={id}
        hasPlan={!!c.plan_id}
        checkpoints={cps}
        checkins={cks}
        goals={goalsArr}
        goalValues={goalValues}
        forms={forms}
        requests={formRequests}
        submissions={submissions}
        clientName={c.full_name}
        clientPhone={c.phone}
        canEdit
        appOrigin={appOrigin}
      />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <GoalsSection
          clientId={id}
          goals={goalsArr}
          checkins={cks}
          goalValues={goalValues}
          canEdit
        />
        <ClientCalls clientId={id} calls={calls ?? []} />
      </div>
    </div>
  );
}
