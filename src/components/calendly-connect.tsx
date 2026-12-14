"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

// Integración Calendly: el admin pega su Personal Access Token y la app crea
// la suscripción del webhook. El token se usa una vez y no se guarda.
export function CalendlyConnect({
  connectedEmail,
}: {
  connectedEmail: string | null;
}) {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "ok" | "error">(
    "idle"
  );
  const [errorKind, setErrorKind] = useState("");

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setState("loading");
    const res = await fetch("/api/calendly/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: token.trim() }),
    });
    if (!res.ok) {
      const { error } = await res.json().catch(() => ({ error: "calendly" }));
      setErrorKind(error);
      setState("error");
      return;
    }
    setToken("");
    setState("ok");
    router.refresh();
  }

  return (
    <div className="space-y-2 rounded-xl border border-border p-4 text-sm">
      <div>
        <p className="font-medium">Calendly</p>
        <p className="opacity-60">
          {connectedEmail
            ? `Conectado como ${connectedEmail}. Las reservas y cancelaciones crean y actualizan leads automáticamente.`
            : "Si agendas con Calendly, conecta tu cuenta y cada reserva creará el lead con su llamada asignada."}
        </p>
      </div>
      <form onSubmit={connect} className="flex items-end gap-2">
        <label className="flex-1 space-y-1">
          <span className="block text-xs opacity-60">
            Personal Access Token
          </span>
          <input
            type="password"
            required
            value={token}
            onChange={(e) => setToken(e.target.value)}
            className="w-full rounded-lg border border-border bg-transparent px-3 py-1.5 outline-none"
          />
        </label>
        <button
          type="submit"
          disabled={state === "loading"}
          className="rounded-button bg-action px-3 py-1.5 font-medium text-action-ink whitespace-nowrap disabled:opacity-50"
        >
          {state === "loading"
            ? "Conectando…"
            : connectedEmail
              ? "Reconectar"
              : "Conectar"}
        </button>
      </form>
      <p className="text-xs opacity-50">
        Calendly → Integrations → API &amp; Webhooks → Personal Access Token.
      </p>
      {state === "ok" && (
        <p className="text-success">Calendly conectado ✓</p>
      )}
      {state === "error" && (
        <p className="text-danger">
          {errorKind === "token"
            ? "Token no válido. Genera uno nuevo en Calendly y vuelve a intentarlo."
            : "No se pudo crear el webhook en Calendly. Revisa el token y tu plan."}
        </p>
      )}
    </div>
  );
}
