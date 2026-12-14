import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { must } from "@/lib/supabase/must";
import { isUuid } from "@/lib/validate";
import { notFound } from "next/navigation";
import type {
  Appointment,
  Lead,
} from "@/lib/types";
import { fmtDate, fmtTime } from "@/lib/crm";
import { LeadActions } from "@/components/lead-actions";
import { myAccountOrigin } from "@/lib/account-url-server";
import { CalendarDays } from "lucide-react";


export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // leads es de admin y comercial (RLS): al coach le daría 404
  await requireStaff(["admin", "comercial"]);
  const supabase = await createClient();

  // must(): sin el cobro pendiente la ficha ofrecería crear otro enlace de pago
  const [leadResult, templatesResult, plansResult, pendingResult, appOrigin] = await Promise.all([
    supabase.from("leads").select("*, appointments(*)").eq("id", id).maybeSingle(),
    supabase.from("message_templates").select("*"),
    supabase.from("plans").select("*").order("name"),
    supabase
      .from("payments")
      .select("id, program, amount, created_at")
      .eq("lead_id", id)
      .eq("status", "pendiente")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    myAccountOrigin(),
  ]);
  const lead = must(leadResult, "lead");
  const templates = must(templatesResult, "lead message_templates");
  const plans = must(plansResult, "lead plans");
  const pendingPayment = must(pendingResult, "lead payments");

  if (!lead) notFound();

  const typedLead = lead as Lead & { appointments: Appointment[] };
  const appt =
    typedLead.appointments?.find((a) => a.status === "agendada") ??
    typedLead.appointments?.[0] ??
    null;

  let closerName = "";
  if (appt) {
    const { data: closer } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", appt.closer_id)
      .single();
    closerName = closer?.full_name ?? "";
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold">{typedLead.full_name}</h1>
        <p className="text-sm opacity-60">
          {typedLead.email} · {typedLead.phone}
          {typedLead.instagram && ` · ${typedLead.instagram}`}
        </p>
        {appt && (
          <p className="mt-1 text-sm">
            <CalendarDays className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Llamada:{" "}
            <span className="capitalize">{fmtDate(appt.starts_at)}</span> a las{" "}
            {fmtTime(appt.starts_at)}
            {closerName && ` con ${closerName}`}
          </p>
        )}
      </div>


      <LeadActions
        lead={typedLead}
        appointment={appt}
        closerName={closerName}
        templates={templates ?? []}
        plans={plans ?? []}
        pendingPayment={
          pendingPayment
        }
        appOrigin={appOrigin}
      />
    </div>
  );
}
