import { notFound } from "next/navigation";
import { PaymentsSection } from "@/components/payments-section";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/supabase/must";
import { getClientHeader } from "@/lib/client-detail";
import { myAccountOrigin } from "@/lib/account-url-server";

export default async function ClientePagosPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { c, me, isCoach, plansArr, optionsArr, payments } =
    await getClientHeader(id);

  // La pestaña no se le pinta al coach, pero la ruta es adivinable: aquí
  // también se cierra. La RLS lo impide de todos modos, esto es para que no
  // vea un panel vacío y crea que está roto.
  if (isCoach) notFound();

  const supabase = await createClient();
  const [templatesResult, invoicesResult, appOrigin] = await Promise.all([
    supabase.from("message_templates").select("*"),
    supabase.from("invoices").select("id, payment_id").eq("client_id", id),
    myAccountOrigin(),
  ]);
  // las plantillas solo rellenan el WhatsApp: sin ellas se puede seguir
  const templates = templatesResult.data;
  if (templatesResult.error) console.error("pagos message_templates", templatesResult.error.message);
  // sin las facturas, cada pago parecería sin facturar y se ofrecería facturarlo otra vez
  const invoiceRows = must(invoicesResult, "pagos invoices");

  const invoiceMap = Object.fromEntries(
    invoiceRows.map((i) => [
      i.payment_id,
      i.id,
    ])
  );

  return (
    <PaymentsSection
      // re-inicializa el selector cuando cambia el programa/modalidad guardados
      key={`${c.plan_id ?? "none"}-${c.payment_mode ?? ""}`}
      client={c}
      payments={payments}
      templates={templates ?? []}
      plans={plansArr}
      planOptions={optionsArr}
      invoices={invoiceMap}
      canInvoice={me?.role === "admin" || me?.role === "comercial"}
      appOrigin={appOrigin}
    />
  );
}
