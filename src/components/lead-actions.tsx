"use client";

import { createClient } from "@/lib/supabase/client";
import { mutate } from "@/lib/supabase/must";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type {
  Appointment,
  Lead,
  LeadStatus,
  MessageTemplate,
  Plan,
} from "@/lib/types";
import { planLabel, planModes, planPrice, planSale, renderTemplate, waLink } from "@/lib/crm";
import type { PaymentMode } from "@/lib/types";

const RESULTS: { status: LeadStatus; label: string }[] = [
  { status: "vendido", label: "Vendido" },
  { status: "perdido", label: "Perdido" },
  { status: "cancelado", label: "Cancelado" },
  { status: "no_acude", label: "No acude" },
];

type PendingPayment = {
  id: string;
  program: string;
  amount: number;
  created_at: string;
};

export function LeadActions({
  lead,
  appointment,
  closerName,
  templates,
  plans,
  pendingPayment = null,
  appOrigin,
}: {
  lead: Lead;
  appointment: Appointment | null;
  closerName: string;
  templates: MessageTemplate[];
  plans: Plan[];
  pendingPayment?: PendingPayment | null;
  // origen del negocio (accountOrigin): los enlaces que se mandan al cliente salen
  // con su host, no con el de la pestaña desde la que se copian
  appOrigin: string;
}) {
  const router = useRouter();
  const [meetLink, setMeetLink] = useState(appointment?.meet_link ?? "");
  const [selPlanId, setSelPlanId] = useState("");
  const [saleLoading, setSaleLoading] = useState(false);
  const [saleError, setSaleError] = useState<string | null>(null);
  // estado del lead, enlace de la llamada y anular cobro
  const [error, setError] = useState<string | null>(null);
  const [saleUrl, setSaleUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const supabase = createClient();

  // Elegir la forma de pago genera el link directamente: sin campos manuales
  async function generatePaymentLink(mode: PaymentMode) {
    const plan = plans.find((p) => p.id === selPlanId);
    if (!plan) return;
    const sale = planSale(plan, mode);
    setSaleError(null);
    setSaleUrl(null);
    setSaleLoading(true);
    const res = await fetch("/api/stripe/payment-link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lead_id: lead.id,
        program: sale.program,
        plan_id: sale.planId || null,
        payment_mode: sale.mode,
        months: Number(sale.months),
        price: Number(sale.price),
      }),
    });
    setSaleLoading(false);
    if (!res.ok) {
      setSaleError(
        res.status === 400
          ? "Revisa las formas de pago del programa."
          : res.status === 404
            ? "El lead o el programa ya no existe en este negocio. Recarga la página."
            : "No se pudo crear el link en Stripe. ¿Está configurada la clave?"
      );
      return;
    }
    const { url } = await res.json();
    setSaleUrl(url);
    const template = templates.find((t) => t.context === "pago");
    const text = template
      ? renderTemplate(template.body, {
          lead,
          appointment,
          closerName,
          pago: {
            programa: sale.program,
            meses: Number(sale.months),
            link: url,
          },
        })
      : url;
    window.open(waLink(lead.phone, text), "_blank");
    router.refresh();
  }

  async function setStatus(status: LeadStatus) {
    setError(null);
    const leadResult = await mutate(supabase.from("leads").update({ status }).eq("id", lead.id));
    if (leadResult.error) return setError(leadResult.error);
    if (appointment) {
      const apptStatus =
        status === "no_acude"
          ? "no_acude"
          : status === "cancelado"
            ? "cancelada"
            : status === "vendido" || status === "perdido"
              ? "realizada"
              : null;
      if (apptStatus) {
        const appt = await mutate(
          supabase.from("appointments").update({ status: apptStatus }).eq("id", appointment.id),
          "El lead se ha actualizado, pero la cita no. Vuelve a elegir el estado."
        );
        if (appt.error) setError(appt.error);
      }
    }
    router.refresh();
  }

  async function saveMeet() {
    if (!appointment) return;
    setError(null);
    const { error } = await mutate(
      supabase.from("appointments").update({ meet_link: meetLink }).eq("id", appointment.id)
    );
    if (error) return setError(error);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      {error && <p className="text-sm text-danger">{error}</p>}
      {appointment && (
        <section className="space-y-2 rounded-xl border border-border p-4">
          <h2 className="text-sm font-medium opacity-60">
            Enlace a la videollamada
          </h2>
          <div className="flex gap-2">
            <input
              value={meetLink}
              onChange={(e) => setMeetLink(e.target.value)}
              placeholder="https://meet.google.com/…"
              className="flex-1 rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none"
            />
            <button
              onClick={saveMeet}
              className="rounded-button border border-border px-3 py-1.5 text-sm hover:bg-hovered"
            >
              Guardar
            </button>
          </div>
          <p className="text-xs opacity-50">
            Se usará en el mensaje de recordatorio ({"{{cita.meet}}"}). La
            generación automática con Google Calendar llegará con la
            integración (CRM-02).
          </p>
        </section>
      )}

      <section className="space-y-2 rounded-xl border border-border p-4">
        <h2 className="text-sm font-medium opacity-60">Venta</h2>
        {pendingPayment && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm">
            <span className="flex-1">
              Link pendiente: <b>{pendingPayment.program}</b> ·{" "}
              {Number(pendingPayment.amount)} € · enviado el{" "}
              {new Date(pendingPayment.created_at).toLocaleDateString("es-ES")}
            </span>
            <button
              onClick={() => {
                const url = `${appOrigin}/pago/${pendingPayment.id}`;
                const text = `Hola ${lead.full_name.split(" ")[0]} te reenvío el enlace de pago de «${pendingPayment.program}»: ${url}`;
                window.open(waLink(lead.phone, text), "_blank");
              }}
              className="rounded-button bg-success-wash border border-success/30 px-3 py-1 text-xs font-medium text-success-ink"
            >
              Reenviar por WhatsApp
            </button>
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(
                  `${appOrigin}/pago/${pendingPayment.id}`
                );
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="text-xs opacity-60 hover:opacity-100"
            >
              {copied ? "Copiado ✓" : "Copiar link"}
            </button>
            <button
              onClick={async () => {
                if (!window.confirm("¿Anular el link pendiente?")) return;
                setError(null);
                const { error } = await mutate(
                  supabase.from("payments").delete().eq("id", pendingPayment.id),
                  "No se pudo anular el link. Inténtalo de nuevo."
                );
                if (error) return setError(error);
                router.refresh();
              }}
              className="text-xs opacity-60 hover:opacity-100"
            >
              Anular
            </button>
          </div>
        )}
        <div className="space-y-2 text-sm">
          <label className="block max-w-sm space-y-1">
            <span className="text-xs opacity-60">Programa</span>
            <select
              value={selPlanId}
              onChange={(e) => setSelPlanId(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-2 py-1.5 outline-none"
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
            const plan = plans.find((p) => p.id === selPlanId);
            if (!plan) return null;
            const modes = planModes(plan);
            if (modes.length === 0) {
              return (
                <p className="rounded-lg border border-warning/30 bg-warning-wash px-3 py-2 text-xs text-warning-ink">
                  Este programa no tiene formas de pago configuradas.
                </p>
              );
            }
            return (
              <div className="flex flex-wrap gap-2">
                {modes.includes("completo") && (
                  <button
                    onClick={() => generatePaymentLink("completo")}
                    disabled={saleLoading}
                    className="rounded-button bg-action px-4 py-2 font-medium text-action-ink disabled:opacity-40"
                  >
                    Pago completo · {planPrice(plan)} €
                  </button>
                )}
                {modes.includes("fraccionado") && (
                  <button
                    onClick={() => generatePaymentLink("fraccionado")}
                    disabled={saleLoading}
                    className="rounded-button bg-action px-4 py-2 font-medium text-action-ink disabled:opacity-40"
                  >
                    Fraccionado · {plan.installments} plazos de {plan.installment_amount} €
                  </button>
                )}
                {saleLoading && <span className="self-center text-xs opacity-60">Generando…</span>}
              </div>
            );
          })()}
        </div>
        {saleUrl && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate font-mono text-xs">{saleUrl}</span>
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(saleUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="rounded-button border border-border px-3 py-1 text-xs hover:bg-hovered"
            >
              {copied ? "Copiado ✓" : "Copiar"}
            </button>
          </div>
        )}
        {saleError && <p className="text-sm text-danger">{saleError}</p>}
        <p className="text-xs opacity-50">
          Al elegir la forma de pago se crea el link de Stripe y se abre
          WhatsApp con el mensaje listo. Cuando el lead pague, se marca como
          vendido y el cliente se crea solo; el fraccionado activa el cobro
          automático de los plazos.
        </p>
      </section>

      <section className="space-y-2 rounded-xl border border-border p-4">
        <h2 className="text-sm font-medium opacity-60">Resultado de la llamada</h2>
        <div className="flex flex-wrap gap-2">
          {RESULTS.map((r) => (
            <button
              key={r.status}
              onClick={() => setStatus(r.status)}
              className={`rounded-button px-3 py-1.5 text-sm font-medium ${
                lead.status === r.status
                  ? "bg-action text-action-ink"
                  : "border border-border hover:bg-hovered"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
