"use client";

import { useState } from "react";

// Entra en una instancia como "Soporte EnUno" (admin) vía magic link
export function OpsAccessButton({ refId }: { refId: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function enter() {
    setError(false);
    setLoading(true);
    const res = await fetch("/api/ops/access", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ref: refId }),
    });
    setLoading(false);
    if (!res.ok) {
      setError(true);
      return;
    }
    const { url } = await res.json();
    window.open(url, "_blank");
  }

  return (
    <button
      onClick={enter}
      disabled={loading}
      className={`rounded-button px-2 py-0.5 text-xs font-medium text-white disabled:opacity-40 ${
        error ? "bg-danger" : "bg-accent"
      }`}
      title="Entra en la instancia como «Soporte EnUno» (admin) con un enlace de un solo uso"
    >
      {loading ? "…" : error ? "Error" : "Entrar"}
    </button>
  );
}
