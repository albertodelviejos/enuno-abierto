"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AppForm, FormRequest, FormSubmission } from "@/lib/types";
import { waLink } from "@/lib/crm";
import { answerText } from "@/lib/client-summary";
import { ClipboardList } from "lucide-react";
import { Panel } from "@/components/panel";
import { FormComparison } from "@/components/form-comparison";

// Respuestas de formularios periódicos (check-in, pre-optimización, pre-renovación)
export function FormsSection({
  forms,
  submissions,
  requests = [],
  clientId,
  clientName,
  clientPhone,
  appOrigin,
}: {
  forms: AppForm[];
  submissions: FormSubmission[];
  requests?: FormRequest[];
  clientId?: string;
  clientName?: string;
  clientPhone?: string;
  // origen del negocio (accountOrigin): los enlaces que se mandan al cliente salen
  // con su host, no con el de la pestaña desde la que se copian
  appOrigin: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [reqFormId, setReqFormId] = useState("");
  const [copied, setCopied] = useState<string | null>(null);

  const form = (id: string) => forms.find((f) => f.id === id);
  const label = (formId: string, key: string) =>
    form(formId)?.fields.find((f) => f.key === key)?.label ?? key;

  const requestables = forms.filter((f) => f.active && f.kind !== "onboarding");

  function linkFor(requestId: string) {
    return `${appOrigin}/f/${requestId}`;
  }

  // genera el link único de este cliente y abre WhatsApp con él (Google Forms style)
  async function requestForm() {
    const f = forms.find((x) => x.id === reqFormId);
    if (!f || !clientId) return;
    const { data } = await createClient()
      .from("form_requests")
      .insert({ form_id: f.id, client_id: clientId })
      .select("id")
      .single();
    if (!data) return;
    if (clientPhone) {
      const text = `Hola ${clientName?.split(" ")[0] ?? ""} te toca rellenar «${f.name}» (1 min). Ábrelo aquí: ${linkFor(data.id)}`;
      window.open(waLink(clientPhone, text), "_blank");
    } else {
      await navigator.clipboard.writeText(linkFor(data.id));
      setCopied(data.id);
    }
    setReqFormId("");
    router.refresh();
  }

  async function copyLink(id: string) {
    await navigator.clipboard.writeText(linkFor(id));
    setCopied(id);
    setTimeout(() => setCopied(null), 2000);
  }

  async function removeRequest(r: FormRequest) {
    if (!window.confirm("¿Anular esta petición? El link dejará de funcionar."))
      return;
    await createClient().from("form_requests").delete().eq("id", r.id);
    router.refresh();
  }

  const requestRow = clientId && requestables.length > 0 && (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2 text-sm">
        <label className="flex-1 min-w-40 space-y-1">
          <span className="text-xs opacity-60">Pedir formulario</span>
          <select
            value={reqFormId}
            onChange={(e) => setReqFormId(e.target.value)}
            className="w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none"
          >
            <option value="">Elegir formulario…</option>
            {requestables.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <button
          onClick={requestForm}
          disabled={!reqFormId}
          className="rounded-button bg-success-wash border border-success/30 px-3 py-1.5 text-sm font-medium text-success-ink disabled:opacity-40"
        >
          {clientPhone ? "Pedir por WhatsApp" : "Generar link"}
        </button>
      </div>
      {requests.length > 0 && (
        <div className="grid gap-1 text-sm">
          {requests.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border px-3 py-1.5"
            >
              <span className="flex-1 min-w-32">
                {form(r.form_id)?.name ?? "Formulario"}
              </span>
              <span className="text-xs opacity-50">
                {new Date(r.created_at).toLocaleDateString("es-ES")}
              </span>
              {r.submitted_at ? (
                <span className="rounded-full bg-success-wash border border-success/30 px-2 py-0.5 text-xs text-success-ink">
                  Respondido ✓
                </span>
              ) : (
                <span className="rounded-full bg-warning-wash border border-warning/30 px-2 py-0.5 text-xs text-warning-ink">
                  Pendiente
                </span>
              )}
              <button
                onClick={() => copyLink(r.id)}
                className="text-xs opacity-60 hover:opacity-100"
              >
                {copied === r.id ? "Copiado ✓" : "Copiar link"}
              </button>
              {!r.submitted_at && (
                <button
                  onClick={() => removeRequest(r)}
                  className="text-xs opacity-60 hover:opacity-100"
                >
                  Anular
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  if (!submissions.length) {
    return (
      <Panel icon={ClipboardList} title="Check-ins y formularios" bodyClassName="space-y-3">
        <p className="text-sm opacity-60">
          Sin respuestas todavía. El cliente los rellena desde su app
          (pestaña Progreso).
        </p>
        {requestRow}
      </Panel>
    );
  }

  return (
    <Panel
      icon={ClipboardList}
      title={`Check-ins y formularios (${submissions.length})`}
      bodyClassName="space-y-2"
    >
      {requestRow}
      <FormComparison forms={forms} submissions={submissions} />
      {submissions.map((s) => (
        <div
          key={s.id}
          className="rounded-lg border border-border px-3 py-2 text-sm"
        >
          <button
            onClick={() => setOpen(open === s.id ? null : s.id)}
            className="flex w-full items-center gap-2 text-left"
          >
            <span className="flex-1 font-medium">
              {form(s.form_id)?.name ?? "Formulario"}
            </span>
            <span className="opacity-60">
              {new Date(s.created_at).toLocaleDateString("es-ES")}
            </span>
            <span>{open === s.id ? "▾" : "▸"}</span>
          </button>
          {open === s.id && (
            <dl className="mt-2 space-y-2 border-t border-border  pt-2">
              {Object.entries(s.answers).map(([k, v]) => (
                <div key={k}>
                  <dt className="font-medium">{label(s.form_id, k)}</dt>
                  <dd className="opacity-70">{answerText(v) || "—"}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      ))}
    </Panel>
  );
}
