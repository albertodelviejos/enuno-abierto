import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { must } from "@/lib/supabase/must";
import { addMonths, localToday } from "@/lib/dates";
import type {
  FinanceSummary,
  TeamInvoice,
} from "@/lib/types";
import { FinanceBars } from "@/components/finance-bars";
import { ExpensesManager } from "@/components/expenses-manager";
import { TeamTermsManager } from "@/components/team-terms-manager";
import { TeamInvoicesManager } from "@/components/team-invoices-manager";


export default async function FinanzasPage() {
  await requireStaff(["admin"]);
  const supabase = await createClient();

  const today = localToday();
  const from = addMonths(today, -11);
  // Gastos, condiciones y facturas del equipo: una lista vacía por un fallo invita a
  // volver a darlos de alta. Si falla algo, error.tsx.
  const [summaryResult, expensesResult, teamResult, termsResult, invoicesResult] =
    await Promise.all([
      supabase.rpc("finance_summary", {
        p_from: from,
        p_to: today,
      }),
      supabase.from("expenses").select("*").order("date", { ascending: false }).limit(30),
      supabase.from("profiles").select("*").eq("active", true).order("full_name"),
      supabase.from("member_terms").select("*"),
      supabase
        .from("team_invoices")
        .select("*")
        .order("year", { ascending: false })
        .order("month", { ascending: false })
        .limit(36),
    ]);
  const summary = must(summaryResult, "finance_summary");
  const expenses = must(expensesResult, "finanzas expenses");
  const team = must(teamResult, "finanzas profiles");
  const terms = must(termsResult, "finanzas member_terms");
  const invoices = must(invoicesResult, "finanzas team_invoices");

  return (
    <div className="max-w-3xl space-y-8">
      <h1 className="text-xl font-semibold">Finanzas</h1>
      <FinanceBars summary={(summary as FinanceSummary) ?? { months: [], by_category: {} }} />
      <ExpensesManager expenses={expenses} />
      <TeamTermsManager
        team={team}
        terms={terms}
      />
      <TeamInvoicesManager
        team={team}
        terms={terms}
        invoices={invoices as TeamInvoice[]}
      />
    </div>
  );
}
