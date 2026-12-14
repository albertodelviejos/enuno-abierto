import { adminClient } from "@/lib/supabase/admin";
import { notFound } from "next/navigation";
import { must } from "@/lib/supabase/must";
import { Check } from "lucide-react";
import { IconTile } from "@/components/icon-tile";

const eur = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
});

export default async function PagoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const admin = adminClient();
  // un fallo de la base no es «este pago no existe»: error.tsx
  const payment = must(
    await admin
      .from("payments")
      .select(
        "program, months, amount, stripe_url, status, leads(full_name), clients(full_name)"
      )
      .eq("id", id)
      .maybeSingle(),
    "pago"
  );
  if (!payment) notFound();

  const fullName =
    payment.leads?.full_name ??
    payment.clients?.full_name ??
    "";
  const firstName = fullName.split(" ")[0] ?? "";

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6 text-center">
        {payment.status === "pagado" ? (
          <>
            <IconTile icon={Check} tone="success" />
            <h1 className="text-3xl font-semibold">¡Pago completado!</h1>
            <p className="opacity-70">
              {firstName && `${firstName}, `}ya está todo listo. En breve nos
              pondremos en contacto contigo para empezar.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-3xl font-semibold">
              {firstName ? `${firstName}, aquí` : "Aquí"} tienes tu programa
            </h1>
            <div className="space-y-1 rounded-2xl border border-border p-6">
              <p className="text-xl font-medium">{payment.program}</p>
              <p className="opacity-60">{payment.months} meses</p>
              <p className="text-3xl font-semibold pt-2">
                {eur.format(Number(payment.amount))}
              </p>
            </div>
            <a
              href={payment.stripe_url}
              className="block w-full rounded-xl bg-action py-3 font-medium text-action-ink"
            >
              Pagar ahora
            </a>
            <p className="text-xs opacity-50">
              Pago seguro a través de Stripe. Admite tarjeta y pago
              fraccionado si está disponible en tu país.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
