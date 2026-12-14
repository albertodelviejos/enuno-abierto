import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/supabase/must";
import { isUuid } from "@/lib/validate";
import { notFound } from "next/navigation";
import type { Invoice } from "@/lib/types";
import { PrintButton } from "@/components/print-button";

const eur = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
});

// Factura imprimible (el "PDF" es imprimir → guardar como PDF)
export default async function FacturaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  // un fallo de la base no es «esta factura no existe»
  const data = must(
    await supabase.from("invoices").select("*").eq("id", id).maybeSingle(),
    "factura"
  );
  if (!data) notFound();
  const inv = data as Invoice;

  const number = `F-${inv.year}-${String(inv.seq).padStart(4, "0")}`;
  const base = inv.total / (1 + inv.vat_rate / 100);
  const vat = inv.total - base;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-8 p-8 print:p-0">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Factura {number}</h1>
          <p className="text-sm opacity-60">
            Fecha: {new Date(inv.date).toLocaleDateString("es-ES")}
          </p>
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
            <td className="py-3">{inv.concept}</td>
            <td className="py-3 text-right tabular-nums">
              {eur.format(base)}
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td className="py-1 text-right opacity-60">Base imponible</td>
            <td className="py-1 text-right tabular-nums">{eur.format(base)}</td>
          </tr>
          <tr>
            <td className="py-1 text-right opacity-60">
              IVA ({inv.vat_rate} %)
            </td>
            <td className="py-1 text-right tabular-nums">{eur.format(vat)}</td>
          </tr>
          <tr className="text-base font-semibold">
            <td className="py-2 text-right">Total</td>
            <td className="py-2 text-right tabular-nums">
              {eur.format(Number(inv.total))}
            </td>
          </tr>
        </tfoot>
      </table>

      <p className="text-xs opacity-50">
        Factura pagada. Importe recibido a través de la pasarela de pago o
        transferencia.
      </p>
    </main>
  );
}
