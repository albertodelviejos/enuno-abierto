"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Client, PaymentMode, Plan, PlanPaymentOption } from "@/lib/types";
import { planLabel, planModes } from "@/lib/crm";
import { StickyNote } from "lucide-react";

const inputCls =
  "w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none";

export function ClientCard({
  client,
  plans,
  planOptions = [],
  showHeader = true,
  suggestedObjective,
}: {
  client: Client;
  plans: Plan[];
  planOptions?: PlanPaymentOption[];
  showHeader?: boolean;
  suggestedObjective?: string;
}) {
  const router = useRouter();
  const [fields, setFields] = useState({
    plan_id: client.plan_id ?? "",
    payment_mode: client.payment_mode ?? "",
    payment_option_id: client.payment_option_id ?? "",
    agreed_price: client.agreed_price != null ? String(client.agreed_price) : "",
    objective: client.objective,
    programmed_until: client.programmed_until ?? "",
    period_start: client.period_start ?? "",
    period_end: client.period_end ?? "",
    whatsapp_group: client.whatsapp_group,
    notes: client.notes,
  });
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // guardado consistente: detectar ediciones pendientes y avisar antes de salir
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(fields));
  const dirty = JSON.stringify(fields) !== savedSnapshot;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const supabase = createClient();

  async function save() {
    setError(null);
    setSaved(false);
    const { error } = await supabase
      .from("clients")
      .update({
        plan_id: fields.plan_id || null,
        // ponytail: sin plan seleccionado se conserva el texto legado de clients.program
        program: fields.plan_id
          ? plans.find((p) => p.id === fields.plan_id)?.name ?? client.program
          : client.program,
        payment_mode: fields.payment_mode || null,
        payment_option_id: fields.payment_option_id || null,
        agreed_price: fields.agreed_price ? Number(fields.agreed_price) : null,
        objective: fields.objective,
        programmed_until: fields.programmed_until || null,
        period_start: fields.period_start || null,
        period_end: fields.period_end || null,
        whatsapp_group: fields.whatsapp_group,
      })
      .eq("id", client.id);
    if (error) {
      setError(error.message);
      return;
    }
    // Las notas son del equipo: viven en client_internal, que el cliente no lee
    // (lib/client-internal). Sin filas, la RLS no deja: no darlas por guardadas.
    const { data: notesRows, error: notesError } = await supabase
      .from("client_internal")
      .update({ notes: fields.notes })
      .eq("client_id", client.id)
      .select("client_id");
    if (notesError || !notesRows.length) {
      setError(notesError?.message ?? "No se han podido guardar las notas.");
      return;
    }
    setSaved(true);
    setSavedSnapshot(JSON.stringify(fields));
    router.refresh();
  }

  return (
    <div className="space-y-5">
      {showHeader && (
        <div>
          <h1 className="text-xl font-semibold">
            {client.full_name}
            {client.notes && <span title="Tiene anotaciones"> <StickyNote className="inline h-3.5 w-3.5 align-[-2px] text-muted" aria-hidden="true" /></span>}
          </h1>
          <p className="text-sm opacity-60">
            {client.email} · {client.phone}
            {client.instagram && ` · ${client.instagram}`}
          </p>
        </div>
      )}

      <section className="space-y-3 rounded-xl border border-border p-4">
        <h2 className="text-sm font-medium opacity-60">Programa</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span className="opacity-60">Programa contratado</span>
            <select
              value={fields.plan_id}
              onChange={(e) => {
                const plan = plans.find((p) => p.id === e.target.value);
                const modes = plan ? planModes(plan) : [];
                setFields((f) => ({
                  ...f,
                  plan_id: e.target.value,
                  // la modalidad se ajusta al programa: única -> se autoselecciona,
                  // inválida -> se limpia (también la de catálogo si es de otro plan)
                  payment_mode:
                    modes.length === 1
                      ? modes[0]
                      : modes.includes(f.payment_mode as PaymentMode)
                        ? f.payment_mode
                        : "",
                  payment_option_id: planOptions.some(
                    (o) => o.id === f.payment_option_id && o.plan_id === e.target.value
                  )
                    ? f.payment_option_id
                    : "",
                }));
              }}
              className={`${inputCls} bg-background`}
            >
              <option value="">
                {client.program && !client.plan_id
                  ? `${client.program} (sin catálogo)`
                  : "Sin programa"}
              </option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {planLabel(p)}
                </option>
              ))}
            </select>
          </label>
          {(() => {
            const plan = plans.find((p) => p.id === fields.plan_id);
            // sin programa de catálogo (legado) se ofrecen ambas modalidades
            const modes: PaymentMode[] = plan
              ? planModes(plan)
              : ["completo", "fraccionado"];
            const catalogOptions = planOptions.filter(
              (o) => o.plan_id === fields.plan_id
            );
            return (
              <label className="space-y-1 text-sm">
                <span className="opacity-60">Modalidad de pago</span>
                <select
                  // las modalidades de catálogo se codifican como "opt:<id>";
                  // los valores planos son las modalidades legadas del plan
                  value={
                    fields.payment_option_id
                      ? `opt:${fields.payment_option_id}`
                      : fields.payment_mode
                  }
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v.startsWith("opt:")) {
                      const opt = catalogOptions.find((o) => `opt:${o.id}` === v);
                      setFields((f) => ({
                        ...f,
                        payment_option_id: v.slice(4),
                        payment_mode: opt?.installments ? "fraccionado" : "completo",
                      }));
                    } else {
                      setFields((f) => ({
                        ...f,
                        payment_option_id: "",
                        payment_mode: v as PaymentMode | "",
                      }));
                    }
                  }}
                  className={`${inputCls} bg-background`}
                >
                  <option value="">Sin especificar</option>
                  {(modes.includes("completo") ||
                    fields.payment_mode === "completo") && (
                    <option value="completo">
                      Pago completo
                      {!modes.includes("completo") && " (no configurado en el programa)"}
                    </option>
                  )}
                  {(modes.includes("fraccionado") ||
                    fields.payment_mode === "fraccionado") && (
                    <option value="fraccionado">
                      {plan?.installments && plan?.installment_amount
                        ? `Fraccionado (${plan.installments} plazos de ${plan.installment_amount} €)`
                        : "Fraccionado"}
                      {!modes.includes("fraccionado") &&
                        " (no configurado en el programa)"}
                    </option>
                  )}
                  {catalogOptions.map((o) => (
                    <option key={o.id} value={`opt:${o.id}`}>
                      {o.label}
                      {o.installments && o.installment_amount
                        ? ` (${o.installments} plazos de ${o.installment_amount} € · ${o.total} €)`
                        : ` (${o.total} €)`}
                    </option>
                  ))}
                </select>
                {plan && modes.length === 0 && catalogOptions.length === 0 && (
                  <span className="block text-xs text-warning">
                    Este programa no tiene formas de pago configuradas.
                  </span>
                )}
              </label>
            );
          })()}
          <label className="space-y-1 text-sm">
            <span className="opacity-60">Precio acordado (€, opcional)</span>
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="Solo para acuerdos fuera de catálogo (promos)"
              value={fields.agreed_price}
              onChange={(e) =>
                setFields((f) => ({ ...f, agreed_price: e.target.value }))
              }
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="opacity-60">Objetivo</span>
            <input
              placeholder="p. ej. Perder 10 kgs y barriga"
              value={fields.objective}
              onChange={(e) =>
                setFields((f) => ({ ...f, objective: e.target.value }))
              }
              className={inputCls}
            />
            {suggestedObjective && suggestedObjective !== fields.objective && (
              <button
                type="button"
                onClick={() =>
                  setFields((f) => ({ ...f, objective: suggestedObjective }))
                }
                className="block text-left text-xs text-accent-strong hover:underline"
                title="Respuesta del cliente en un formulario con campo vinculado a Objetivo"
              >
                Del formulario: «
                {suggestedObjective.length > 60
                  ? `${suggestedObjective.slice(0, 60)}…`
                  : suggestedObjective}
                » · Usar
              </button>
            )}
          </label>
          <label className="space-y-1 text-sm">
            <span className="opacity-60">Programado hasta</span>
            <input
              type="date"
              title="Hasta qué fecha tiene entrenamiento programado"
              value={fields.programmed_until}
              onChange={(e) =>
                setFields((f) => ({ ...f, programmed_until: e.target.value }))
              }
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="opacity-60">Grupo de WhatsApp (enlace)</span>
            <input
              value={fields.whatsapp_group}
              onChange={(e) =>
                setFields((f) => ({ ...f, whatsapp_group: e.target.value }))
              }
              placeholder="https://chat.whatsapp.com/…"
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="opacity-60">Inicio del periodo</span>
            <input
              type="date"
              value={fields.period_start}
              onChange={(e) =>
                setFields((f) => ({ ...f, period_start: e.target.value }))
              }
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="opacity-60">Fin del periodo</span>
            <input
              type="date"
              value={fields.period_end}
              onChange={(e) =>
                setFields((f) => ({ ...f, period_end: e.target.value }))
              }
              className={inputCls}
            />
          </label>
        </div>
        <label className="block space-y-1 text-sm">
          <span className="opacity-60">
            Anotaciones (el cliente sale marcado mientras haya algo escrito)
          </span>
          <textarea
            value={fields.notes}
            onChange={(e) =>
              setFields((f) => ({ ...f, notes: e.target.value }))
            }
            rows={3}
            className={`${inputCls} ${
              fields.notes ? "border-warning" : ""
            }`}
          />
        </label>
        {error && <p className="text-sm text-danger">{error}</p>}
        {saved && !dirty && <p className="text-sm text-success">Guardado ✓</p>}
        {dirty && (
          <p className="text-sm text-warning">
            Cambios sin guardar
          </p>
        )}
        <button
          onClick={save}
          className="rounded-button bg-action px-4 py-2 text-sm font-medium text-action-ink"
        >
          Guardar
        </button>
      </section>
    </div>
  );
}
