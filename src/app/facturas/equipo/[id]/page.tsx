import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/supabase/must";
import { isUuid } from "@/lib/validate";
import { notFound } from "next/navigation";
import type { TeamInvoice } from "@/lib/types";
import { PrintButton } from "@/components/print-button";

const eur = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });

const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

// Factura del miembro del equipo a la empresa (fijo + comisión − IRPF)
export default async function FacturaEquipoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  // un fallo de la base no es «esta factura no existe»
  const data = must(
    await supabase.from("team_invoices").select("*").eq("id", id).maybeSingle(),
    "factura de equipo"
  );
  if (!data) notFound();
  const inv = data as TeamInvoice;

  const gross = Number(inv.base) + Number(inv.commission);
  const irpf = (gross * Number(inv.irpf_pct)) / 100;
  const net = gross - irpf;
  const period = `${MONTHS[inv.month - 1]} ${inv.year}`;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-8 p-8 print:p-0">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold">
            Factura {inv.year}-{String(inv.month).padStart(2, "0")}
          </h1>
          <p className="text-sm capitalize opacity-60">Periodo: {period}</p>
        </div>
        <PrintButton />
      </div>

      <div className="grid grid-cols-2 gap-6 text-sm">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide opacity-50">
            Emisor
          </p>
          <p className="font-medium">{inv.seller.name || "—"}</p>
          <p className="opacity-70">{inv.seller.nif}</p>
          <p className="opacity-70">{inv.seller.address}</p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide opacity-50">
            Cliente
          </p>
          <p className="font-medium">{inv.buyer.name || "—"}</p>
          <p className="opacity-70">{inv.buyer.nif}</p>
          <p className="opacity-70">{inv.buyer.address}</p>
        </div>
      </div>

      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-black/20 dark:border-white/20 text-left">
            <th className="py-2 font-medium">Concepto</th>
            <th className="py-2 text-right font-medium">Importe</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-border">
            <td className="py-3 capitalize">Servicios profesionales — {period}</td>
            <td className="py-3 text-right tabular-nums">
              {eur.format(Number(inv.base))}
            </td>
          </tr>
          <tr className="border-b border-border">
            <td className="py-3">
              Comisión sobre ventas ({eur.format(Number(inv.sales_total))})
            </td>
            <td className="py-3 text-right tabular-nums">
              {eur.format(Number(inv.commission))}
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td className="py-1 text-right opacity-60">Subtotal</td>
            <td className="py-1 text-right tabular-nums">{eur.format(gross)}</td>
          </tr>
          <tr>
            <td className="py-1 text-right opacity-60">
              Retención IRPF ({Number(inv.irpf_pct)} %)
            </td>
            <td className="py-1 text-right tabular-nums">−{eur.format(irpf)}</td>
          </tr>
          <tr className="text-base font-semibold">
            <td className="py-2 text-right">Total a percibir</td>
            <td className="py-2 text-right tabular-nums">{eur.format(net)}</td>
          </tr>
        </tfoot>
      </table>

      <p className="text-xs opacity-50">
        {inv.status === "pagada"
          ? `Pagada el ${new Date(inv.paid_at!).toLocaleDateString("es-ES")}.`
          : "Pendiente de pago."}
      </p>
    </main>
  );
}
