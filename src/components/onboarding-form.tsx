"use client";

import { useState } from "react";
import type { AppForm } from "@/lib/types";
import { SignaturePad } from "@/components/signature-pad";
import { Check } from "lucide-react";
import { IconTile } from "@/components/icon-tile";

const inputCls =
  "w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none";

// El token es el del enlace (/onboarding/<token>); el negocio, el cliente y el
// formulario los resuelve el servidor a partir de él. Con `firmado` el contrato ya
// existe y solo se pide el cuestionario que se perdió al guardarlo.
export function OnboardingForm({
  token,
  form,
  firmado,
  contractText,
}: {
  token: string;
  form: AppForm | null;
  firmado: boolean;
  contractText: string;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [tax, setTax] = useState({ tax_name: "", tax_id: "", tax_address: "" });
  const [accepted, setAccepted] = useState(false);
  const [signature, setSignature] = useState<string | null>(null);
  const [showContract, setShowContract] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  function setAnswer(key: string, value: string) {
    setAnswers((a) => ({ ...a, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!firmado && !accepted) {
      setError("Debes aceptar el contrato para continuar.");
      return;
    }
    if (!firmado && !signature) {
      setError("Falta tu firma en el recuadro.");
      return;
    }
    setLoading(true);
    const res = await fetch("/api/onboarding/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        firmado ? { token, answers } : { token, answers, ...tax, signature }
      ),
    }).catch(() => null);
    setLoading(false);
    if (!res?.ok) {
      setError(
        res?.status === 410 || res?.status === 404
          ? "Este enlace ya no es válido. Pide a tu coach uno nuevo."
          : res?.status === 409
            ? "Esto ya está enviado. Tu coach lo tiene."
            : "No se pudo enviar. Revisa los campos obligatorios."
      );
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <div className="rounded-xl border border-border p-8 text-center space-y-2">
        <IconTile icon={Check} tone="success" />
        <h2 className="text-xl font-semibold">¡Enviado!</h2>
        <p className="text-sm opacity-70">
          Tu coach ya tiene toda la información. Nos vemos dentro.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      {form && (
        <section className="space-y-4">
          {form.fields.map((f) => (
            <label key={f.key} className="block space-y-1 text-sm">
              <span className="font-medium">
                {f.label}
                {f.required && <span className="text-danger"> *</span>}
              </span>
              {f.type === "textarea" ? (
                <textarea
                  required={f.required}
                  rows={3}
                  value={answers[f.key] ?? ""}
                  onChange={(e) => setAnswer(f.key, e.target.value)}
                  className={inputCls}
                />
              ) : f.type === "select" ? (
                <select
                  required={f.required}
                  value={answers[f.key] ?? ""}
                  onChange={(e) => setAnswer(f.key, e.target.value)}
                  className={`${inputCls} bg-background`}
                >
                  <option value="">Elige…</option>
                  {(f.options ?? []).map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : f.type === "checkbox" ? (
                <input
                  type="checkbox"
                  checked={answers[f.key] === "sí"}
                  onChange={(e) => setAnswer(f.key, e.target.checked ? "sí" : "no")}
                  className="h-4 w-4"
                />
              ) : (
                <input
                  type={f.type}
                  required={f.required}
                  value={answers[f.key] ?? ""}
                  onChange={(e) => setAnswer(f.key, e.target.value)}
                  className={inputCls}
                />
              )}
            </label>
          ))}
        </section>
      )}

      {!firmado && (
        <>
          <section className="space-y-3">
            <h2 className="text-lg font-medium">Datos de facturación</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                placeholder="Nombre y apellidos (fiscal)"
                maxLength={200}
                value={tax.tax_name}
                onChange={(e) => setTax((t) => ({ ...t, tax_name: e.target.value }))}
                className={inputCls}
              />
              <input
                required
                placeholder="DNI / NIF"
                maxLength={40}
                value={tax.tax_id}
                onChange={(e) => setTax((t) => ({ ...t, tax_id: e.target.value }))}
                className={inputCls}
              />
            </div>
            <input
              required
              placeholder="Dirección completa"
              maxLength={500}
              value={tax.tax_address}
              onChange={(e) => setTax((t) => ({ ...t, tax_address: e.target.value }))}
              className={inputCls}
            />
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-medium">Contrato de servicios</h2>
            <button
              type="button"
              onClick={() => setShowContract(!showContract)}
              className="text-sm underline opacity-70 hover:opacity-100"
            >
              {showContract ? "Ocultar contrato" : "Leer el contrato completo"}
            </button>
            {showContract && (
              <div className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border border-border p-4 text-sm opacity-80">
                {contractText}
              </div>
            )}
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4"
              />
              He leído y acepto el contrato de prestación de servicios.
            </label>
            <SignaturePad onChange={setSignature} />
          </section>
        </>
      )}

      {error && <p className="text-sm text-danger">{error}</p>}
      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-action py-3 font-medium text-action-ink disabled:opacity-50"
      >
        {loading ? "Enviando…" : firmado ? "Enviar" : "Enviar y firmar"}
      </button>
    </form>
  );
}
