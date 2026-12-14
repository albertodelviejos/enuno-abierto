"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Sparkles } from "lucide-react";

const ERRORS: Record<string, string> = {
  no_api_key: "Falta configurar la clave de Anthropic (ANTHROPIC_API_KEY).",
  forbidden: "No tienes permiso para editar esta ficha.",
  ia_failed: "La IA no pudo procesar el texto. Inténtalo de nuevo.",
  quota: "Has llegado al límite diario de usos de la IA. Vuelve a intentarlo mañana.",
  too_large: "El texto es demasiado largo para la IA. Recórtalo y vuelve a probar.",
};

type Kind = "anamnesis" | "resumen";

// Vacía el texto donde vive: la valoración en client_internal.anamnesis (no la ve el
// cliente; lib/client-internal), el resumen del lead en leads.ia_summary. Una consulta por
// tabla, para que el compilador compruebe la columna.
function clearText(kind: Kind, id: string) {
  const supabase = createClient();
  return kind === "anamnesis"
    ? supabase.from("client_internal").update({ anamnesis: "" }).eq("client_id", id)
    : supabase.from("leads").update({ ia_summary: "" }).eq("id", id);
}

export function IaSection({
  kind,
  targetId,
  initial,
  title,
  placeholder,
  buttonLabel,
  clearable = false,
}: {
  kind: Kind;
  targetId: string;
  initial: string;
  title: string;
  placeholder: string;
  buttonLabel: string;
  // permite vaciar el texto: sin esto solo se puede regenerar, y una prueba sobre una
  // ficha real se queda ahí hasta que alguien la sobrescriba
  clearable?: boolean;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [result, setResult] = useState(initial);
  const [open, setOpen] = useState(!initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    setError(null);
    setLoading(true);
    const res = await fetch("/api/ia", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, id: targetId, text }),
    });
    setLoading(false);
    if (!res.ok) {
      const { error: code } = await res.json().catch(() => ({ error: "" }));
      setError(ERRORS[code] ?? "Error inesperado. Inténtalo de nuevo.");
      return;
    }
    const { output } = await res.json();
    setResult(output);
    setText("");
    setOpen(false);
    router.refresh();
  }

  async function clear() {
    if (!clearable) return;
    if (!confirm("¿Borrar el texto? La transcripción no se guarda, así que habrá que volver a pegarla.")) return;
    setError(null);
    const { error } = await clearText(kind, targetId);
    if (error) {
      setError("No se pudo borrar.");
      return;
    }
    setResult("");
    setOpen(true);
    router.refresh();
  }

  return (
    <section className="space-y-3 rounded-xl border border-border p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium opacity-60">{title} <Sparkles className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /></h2>
        <div className="flex items-center gap-3">
          {result && clearable && (
            <button
              onClick={clear}
              className="text-xs opacity-40 hover:opacity-100"
            >
              Borrar
            </button>
          )}
          <button
            onClick={() => setOpen((o) => !o)}
            className="text-xs opacity-60 hover:opacity-100"
          >
            {open ? "Ocultar" : result ? "Regenerar" : "Generar"}
          </button>
        </div>
      </div>

      {result && (
        <p className="whitespace-pre-wrap rounded-lg bg-surface p-3 text-sm">
          {result}
        </p>
      )}

      {open && (
        <div className="space-y-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={placeholder}
            rows={5}
            className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none"
          />
          <button
            onClick={generate}
            disabled={loading || !text.trim()}
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-40"
          >
            {loading ? "Generando con IA…" : buttonLabel}
          </button>
          {error && <p className="text-sm text-danger">{error}</p>}
        </div>
      )}
    </section>
  );
}
