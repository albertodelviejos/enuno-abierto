"use client";

import { useState } from "react";
import { localToday } from "@/lib/dates";
import { useRouter } from "next/navigation";
import type {
  Lead,
  MessageTemplate,
  Client,
  Plan,
  PlanPaymentOption,
  PaymentMode,
} from "@/lib/types";
import {
  paymentTracking,
  planLabel,
  planModes,
  planSale,
  renderTemplate,
  waLink,
} from "@/lib/crm";
import { CreditCard } from "lucide-react";
import { Panel } from "@/components/panel";

type PaymentRow = {
  id: string;
  program: string;
  plan_id: string | null;
  months: number;
  amount: number;
  kind: string;
  payment_mode: string;
  status: string;
  paid_at: string | null;
  created_at: string;
};

const eur = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

export function PaymentsSection({
  client,
  payments,
  templates,
  plans,
  planOptions = [],
  invoices = {},
  canInvoice = false,
  appOrigin,
}: {
  client: Client;
  payments: PaymentRow[];
  templates: MessageTemplate[];
  plans: Plan[];
  planOptions?: PlanPaymentOption[];
  invoices?: Record<string, string>; // payment_id -> invoice_id
  canInvoice?: boolean;
  // origen del negocio (accountOrigin): los enlaces que se mandan al cliente salen
  // con su host, no con el de la pestaña desde la que se copian
  appOrigin: string;
}) {
  const router = useRouter();
  const { current, totalPaid, planPaid, expected, pending, fraccionado, plazosPagados } =
    paymentTracking(client, plans, payments, planOptions);
  const [sale, setSale] = useState(
    planSale(current, client.payment_mode ?? "completo")
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // reenviar el link de un pago pendiente en vez de generar otro duplicado
  function resendPayment(p: PaymentRow) {
    const url = `${appOrigin}/pago/${p.id}`;
    if (client.phone) {
      const text = `Hola ${client.full_name.split(" ")[0]} te reenvío el enlace de pago de «${p.program}»: ${url}`;
      window.open(waLink(client.phone, text), "_blank");
    } else {
      navigator.clipboard.writeText(url);
    }
  }

  async function cancelPayment(p: PaymentRow) {
    if (
      !window.confirm(
        `¿Anular el pago pendiente de «${p.program}» (${eur.format(Number(p.amount))})? El link dejará de valer.`
      )
    )
      return;
    const { createClient } = await import("@/lib/supabase/client");
    await createClient().from("payments").delete().eq("id", p.id);
    router.refresh();
  }

  async function makeInvoice(paymentId: string) {
    setError(null);
    const { createClient } = await import("@/lib/supabase/client");
    const { data, error } = await createClient().rpc("create_invoice", {
      p_payment: paymentId,
    });
    if (error || !data) {
      setError("No se pudo generar la factura.");
      return;
    }
    window.open(`/facturas/${data}`, "_blank");
    router.refresh();
  }

  // ponytail: los plazos se cuentan por plan_id sin acotar periodo; si un
  // cliente repite el mismo programa fraccionado, acotar por period_start.
  const hasPaid = totalPaid > 0;

  // Próximos plazos: el siguiente vence cuando acaba el periodo cubierto
  // (period_end) y los demás cada months/installments meses.
  const upcoming = fraccionado
    ? Array.from(
        { length: Math.max(0, current!.installments! - plazosPagados) },
        (_, i) => {
          if (!client.period_end) return { date: null as Date | null };
          const d = new Date(client.period_end);
          d.setMonth(
            d.getMonth() +
              i * Math.max(1, Math.round(current!.months / current!.installments!))
          );
          return { date: d as Date | null };
        }
      )
    : [];

  const today = localToday();
  const daysLeft = client.period_end
    ? Math.ceil(
        (new Date(client.period_end).getTime() - new Date(today).getTime()) /
          86_400_000
      )
    : null;

  async function generateRenewal() {
    setError(null);
    setLoading(true);
    const res = await fetch("/api/stripe/payment-link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: client.id,
        program: sale.program,
        plan_id: sale.planId || null,
        payment_mode: sale.mode,
        months: Number(sale.months),
        price: Number(sale.price),
      }),
    });
    setLoading(false);
    if (!res.ok) {
      setError(
        res.status === 400
          ? "Revisa programa, meses y precio."
          : res.status === 404
            ? "El cliente o el programa ya no existe en este negocio. Recarga la página."
            : "No se pudo crear el link en Stripe."
      );
      return;
    }
    const { url } = await res.json();
    const template = templates.find((t) => t.context === "renovacion");
    const text = template
      ? renderTemplate(template.body, {
          lead: { full_name: client.full_name } as Lead,
          pago: {
            programa: sale.program,
            meses: Number(sale.months),
            link: url,
          },
        })
      : url;
    if (client.phone) window.open(waLink(client.phone, text), "_blank");
    router.refresh();
  }

  return (
    <Panel
      icon={CreditCard}
      title="Pagos y renovación"
      bodyClassName="space-y-3"
      actions={
        daysLeft !== null && (
          <span
            className={`rounded-full px-2 py-0.5 text-xs ${
              daysLeft <= 14
                ? "bg-warning-wash border border-warning/30 text-warning-ink"
                : "bg-surface"
            }`}
          >
            {daysLeft < 0
              ? `Venció hace ${-daysLeft} días`
              : `Renueva en ${daysLeft} días`}
          </span>
        )
      }
    >
      {client.stripe_subscription_id && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-success/30 bg-success-wash px-3 py-2 text-sm">
          <span className="flex-1 text-success-ink">
            Cobro automático activo: los plazos se cargan solos cada periodo.
          </span>
          {canInvoice && (
            <button
              onClick={async () => {
                if (
                  !window.confirm(
                    "¿Cancelar el cobro automático? Los plazos restantes habrá que cobrarlos con links manuales."
                  )
                )
                  return;
                const res = await fetch("/api/stripe/subscription", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ client_id: client.id }),
                });
                if (!res.ok) {
                  setError("No se pudo cancelar la suscripción.");
                  return;
                }
                router.refresh();
              }}
              className="text-xs opacity-60 hover:opacity-100"
            >
              Cancelar suscripción
            </button>
          )}
        </div>
      )}

      {hasPaid && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-surface px-3 py-2 text-sm">
          <span>
            Total pagado <b className="tabular-nums">{eur.format(totalPaid)}</b>
          </span>
          {current && expected != null && (
            <>
              <span className="opacity-70">
                {current.name}: <span className="tabular-nums">{eur.format(planPaid)}</span> de{" "}
                <span className="tabular-nums">{eur.format(expected)}</span>
              </span>
              {fraccionado && (
                <span className="opacity-70">
                  {plazosPagados}/{current.installments} plazos
                </span>
              )}
              {pending != null && pending > 0 ? (
                <span className="font-medium text-warning">
                  Pendiente {eur.format(pending)}
                </span>
              ) : (
                <span className="font-medium text-success">
                  Al día ✓
                </span>
              )}
            </>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-end gap-2 text-sm">
        <label className="flex-1 min-w-36 space-y-1">
          <span className="text-xs opacity-60">Programa</span>
          <select
            value={sale.planId}
            onChange={(e) => {
              const plan = plans.find((p) => p.id === e.target.value);
              setSale((s) => planSale(plan, s.mode));
            }}
            className={`${inputCls} w-full bg-background`}
          >
            <option value="">Programa…</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {planLabel(p)}
              </option>
            ))}
          </select>
        </label>
        {(() => {
          const plan = plans.find((p) => p.id === sale.planId);
          if (!plan || planModes(plan).length < 2) return null;
          return (
            <label className="space-y-1">
              <span className="text-xs opacity-60">Modalidad</span>
              <select
                value={sale.mode}
                onChange={(e) =>
                  setSale(() => planSale(plan, e.target.value as PaymentMode))
                }
                className={`${inputCls} w-full bg-background`}
              >
                <option value="completo">Pago completo</option>
                <option value="fraccionado">
                  Fraccionado ({plan.installments} plazos)
                </option>
              </select>
            </label>
          );
        })()}
        <label className="w-20 space-y-1">
          <span className="text-xs opacity-60">Meses</span>
          <input
            type="number"
            min="1"
            max="36"
            value={sale.months}
            onChange={(e) => setSale((s) => ({ ...s, months: e.target.value }))}
            className={`${inputCls} w-full`}
          />
        </label>
        <label className="w-28 space-y-1">
          <span className="text-xs opacity-60">Precio €</span>
          <input
            type="number"
            min="1"
            step="0.01"
            value={sale.price}
            onChange={(e) => setSale((s) => ({ ...s, price: e.target.value }))}
            className={`${inputCls} w-full`}
          />
        </label>
        <button
          onClick={generateRenewal}
          disabled={loading || !sale.program || !sale.price}
          className="rounded-button bg-action px-3 py-1.5 font-medium text-action-ink disabled:opacity-40"
        >
          {loading ? "Generando…" : "Link de renovación"}
        </button>
      </div>
      <p className="text-xs opacity-50">
        Al pagar, el periodo se extiende solo desde el fin actual y se
        registran renovación y facturación.
      </p>
      {error && <p className="text-sm text-danger">{error}</p>}

      {upcoming.length > 0 && (
        <div className="space-y-1.5">
          <h3 className="text-xs font-medium opacity-60">Próximos pagos</h3>
          {upcoming.map((u, i) => {
            const overdue = u.date != null && u.date < new Date(today);
            return (
              <div
                key={i}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-sm"
              >
                <span className="flex-1">
                  Plazo {plazosPagados + i + 1} de {current!.installments}
                </span>
                <span className={overdue ? "text-warning" : "opacity-60"}>
                  {u.date
                    ? u.date.toLocaleDateString("es-ES", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      }) + (overdue ? " · vencido" : "")
                    : "sin fecha (falta periodo)"}
                </span>
                <span className="font-medium tabular-nums">
                  {eur.format(current!.installment_amount!)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {payments.length > 0 && (
        <details className="space-y-1.5 text-sm">
          <summary className="cursor-pointer select-none text-xs font-medium opacity-60 hover:opacity-100">
            Historial de pagos ({payments.length})
          </summary>
          {payments.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2"
            >
              <span className="flex-1">
                <span className="font-medium">{p.program}</span>
                <span className="opacity-60">
                  {" "}
                  · {p.months} meses · {p.kind === "renovacion" ? "renovación" : "venta"}
                  {p.payment_mode === "fraccionado" && " · plazo"}
                </span>
              </span>
              <span className="font-medium tabular-nums">
                {eur.format(Number(p.amount))}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  p.status === "pagado"
                    ? "bg-success-wash border border-success/30 text-success-ink"
                    : "bg-warning-wash border border-warning/30 text-warning-ink"
                }`}
              >
                {p.status}
              </span>
              {p.status !== "pagado" && (
                <>
                  <button
                    onClick={() => resendPayment(p)}
                    className="text-xs opacity-60 hover:opacity-100"
                  >
                    Reenviar link
                  </button>
                  <button
                    onClick={() => cancelPayment(p)}
                    className="text-xs opacity-60 hover:opacity-100"
                  >
                    Anular
                  </button>
                </>
              )}
              {p.status === "pagado" &&
                (invoices[p.id] ? (
                  <a
                    href={`/facturas/${invoices[p.id]}`}
                    target="_blank"
                    className="text-xs opacity-60 hover:opacity-100"
                  >
                    Factura ↗
                  </a>
                ) : (
                  canInvoice && (
                    <button
                      onClick={() => makeInvoice(p.id)}
                      className="text-xs opacity-60 hover:opacity-100"
                    >
                      Generar factura
                    </button>
                  )
                ))}
            </div>
          ))}
        </details>
      )}
    </Panel>
  );
}
