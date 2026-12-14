"use client";

import { useState } from "react";

// Conectar la cuenta de Stripe del coach: guarda las claves en account_secrets vía
// /api/stripe/connect (service-role; la tabla no es legible por el navegador). No se
// muestran las claves guardadas, solo si está conectado.
export function StripeConnectForm({
  configured,
  webhookUrl,
}: {
  configured: boolean;
  webhookUrl: string;
}) {
  const [secretKey, setSecretKey] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setSaved(false);
    const res = await fetch("/api/stripe/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret_key: secretKey,
        webhook_secret: webhookSecret,
      }),
    });
    setBusy(false);
    if (res.ok) {
      setSaved(true);
      setSecretKey("");
      setWebhookSecret("");
    } else {
      const { error: err } = await res.json().catch(() => ({ error: "error" }));
      setError(err === "invalid_key" ? "La clave debe empezar por sk_" : "No se pudo guardar");
    }
  }

  return (
    <section className="space-y-2">
      <div>
        <h2 className="text-lg font-medium">Stripe</h2>
        <p className="text-sm opacity-60">
          Conecta tu cuenta de Stripe para cobrar a tus clientes.{" "}
          {configured ? (
            <span className="text-success">Conectada ✓</span>
          ) : (
            <span className="text-warning">Sin conectar</span>
          )}
        </p>
      </div>
      <form onSubmit={save} className="space-y-2">
        <label className="block space-y-1 text-sm">
          <span className="block text-xs opacity-60">
            Clave secreta (Secret key, empieza por sk_)
          </span>
          <input
            type="password"
            autoComplete="off"
            placeholder={configured ? "•••••••• (dejar vacío para no cambiar)" : "sk_live_..."}
            value={secretKey}
            onChange={(e) => setSecretKey(e.target.value)}
            className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none"
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="block text-xs opacity-60">
            Secreto del webhook (Signing secret, empieza por whsec_)
          </span>
          <input
            type="password"
            autoComplete="off"
            placeholder={configured ? "•••••••• (dejar vacío para no cambiar)" : "whsec_..."}
            value={webhookSecret}
            onChange={(e) => setWebhookSecret(e.target.value)}
            className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none"
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-50"
        >
          {busy ? "Guardando…" : "Guardar"}
        </button>
      </form>
      {saved && <p className="text-sm text-success">Guardado ✓</p>}
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="rounded-lg border border-border p-3 text-xs">
        <p className="opacity-60">
          En Stripe → Developers → Webhooks, añade este endpoint y pega su signing secret arriba:
        </p>
        <code className="mt-1 block break-all font-mono opacity-80">{webhookUrl}</code>
      </div>
    </section>
  );
}
