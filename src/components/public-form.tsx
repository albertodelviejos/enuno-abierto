"use client";

import { useState } from "react";
import type { AppForm } from "@/lib/types";
import { FormFields } from "@/components/form-fields";

export function PublicForm({
  requestId,
  form,
}: {
  requestId: string;
  form: AppForm;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await fetch("/api/formularios/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request_id: requestId, answers }),
    });
    setLoading(false);
    if (!res.ok) {
      setError(
        res.status === 409
          ? "Este formulario ya se envió."
          : "No se pudo enviar. Inténtalo de nuevo."
      );
      return;
    }
    setSent(true);
  }

  if (sent) {
    return (
      <p className="rounded-xl border border-success/30 bg-success-wash px-4 py-3 text-sm text-success-ink">
        ¡Enviado! Tu coach ya lo tiene.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <FormFields
        fields={form.fields}
        answers={answers}
        onChange={(key, value) => setAnswers((a) => ({ ...a, [key]: value }))}
      />
      {error && <p className="text-sm text-danger">{error}</p>}
      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-button bg-action py-2 text-sm font-medium text-action-ink disabled:opacity-50"
      >
        {loading ? "Enviando…" : "Enviar"}
      </button>
    </form>
  );
}
