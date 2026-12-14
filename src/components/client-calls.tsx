"use client";

import { createClient } from "@/lib/supabase/client";
import { localToday } from "@/lib/dates";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ClientCall } from "@/lib/types";
import { Phone, Sparkles } from "lucide-react";
import { Panel } from "@/components/panel";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

const ERRORES: Record<string, string> = {
  no_api_key: "Falta configurar la clave de Anthropic (ANTHROPIC_API_KEY).",
  forbidden: "No tienes permiso para editar esta ficha.",
  ia_empty: "La IA no devolvió nada. Inténtalo de nuevo.",
  quota: "Has llegado al límite diario de usos de la IA. Vuelve a intentarlo mañana.",
  too_large: "El texto es demasiado largo para la IA. Recórtalo y vuelve a probar.",
};

/**
 * Llamadas con el cliente: se pega la transcripción y la IA saca el resumen de
 * seguimiento. La transcripción se guarda entera y se puede volver a resumir, porque
 * la fuente es ella y el resumen es derivado.
 */
export function ClientCalls({
  clientId,
  calls,
}: {
  clientId: string;
  calls: ClientCall[];
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [campos, setCampos] = useState({
    date: localToday(),
    title: "",
    transcript: "",
  });
  const [verTranscripcion, setVerTranscripcion] = useState<string | null>(null);
  const [resumiendo, setResumiendo] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setGuardando(true);
    const texto = campos.transcript.trim();
    const { data, error } = await createClient()
      .from("client_calls")
      .insert({
        client_id: clientId,
        date: campos.date,
        title: campos.title.trim(),
        transcript: texto,
      })
      .select("id")
      .single();
    setGuardando(false);
    if (error) return setError("No se pudo guardar la llamada.");
    setCampos({
      date: localToday(),
      title: "",
      transcript: "",
    });
    setAbierto(false);
    router.refresh();
    // recién guardada: se resume sola, que es para lo que se pega. El texto va
    // explícito porque el formulario ya se ha limpiado y aún no está en `calls`.
    resumir(data.id, texto);
  }

  async function resumir(id: string, texto?: string) {
    setError(null);
    setResumiendo(id);
    const res = await fetch("/api/ia", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "llamada",
        id,
        text: texto ?? calls.find((c) => c.id === id)?.transcript ?? "",
      }),
    });
    setResumiendo(null);
    if (!res.ok) {
      const { error: code } = await res.json().catch(() => ({ error: "" }));
      return setError(ERRORES[code] ?? "La IA no pudo procesar la transcripción.");
    }
    router.refresh();
  }

  async function borrar(id: string) {
    const { error } = await createClient()
      .from("client_calls")
      .delete()
      .eq("id", id);
    if (error) return setError("No se pudo borrar.");
    router.refresh();
  }

  return (
    <Panel
      icon={Phone}
      title={`Llamadas con el cliente ${calls.length > 0 ? `(${calls.length})` : ""}`}
      bodyClassName="space-y-3"
      actions={
        <button
          onClick={() => setAbierto((a) => !a)}
          className="text-xs opacity-60 hover:opacity-100"
        >
          {abierto ? "Cancelar" : "+ Añadir llamada"}
        </button>
      }
    >

      {abierto && (
        <form onSubmit={guardar} className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <input
              type="date"
              value={campos.date}
              onChange={(e) => setCampos((c) => ({ ...c, date: e.target.value }))}
              className={inputCls}
            />
            <input
              value={campos.title}
              onChange={(e) => setCampos((c) => ({ ...c, title: e.target.value }))}
              placeholder="Motivo (control del mes 3, llamada de optimización…)"
              className={`${inputCls} flex-1 min-w-52`}
            />
          </div>
          <textarea
            required
            value={campos.transcript}
            onChange={(e) =>
              setCampos((c) => ({ ...c, transcript: e.target.value }))
            }
            placeholder="Pega aquí la transcripción de la llamada"
            rows={6}
            className={`${inputCls} w-full`}
          />
          <button
            type="submit"
            disabled={guardando || !campos.transcript.trim()}
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-40"
          >
            {guardando ? "Guardando…" : <><Sparkles className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Guardar y resumir con IA</>}
          </button>
        </form>
      )}

      {error && <p className="text-sm text-danger">{error}</p>}

      {!calls.length && !abierto && (
        <p className="text-sm opacity-60">
          Aún no hay llamadas. Pega la transcripción de una y la IA te saca los
          acuerdos, las dificultades y lo que hay que vigilar.
        </p>
      )}

      <div className="space-y-2">
        {calls.map((c) => (
          <div key={c.id} className="rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">
                {new Date(c.date).toLocaleDateString("es-ES", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </span>
              {c.title && <span className="opacity-70">· {c.title}</span>}
              <span className="flex-1" />
              <button
                onClick={() =>
                  setVerTranscripcion(verTranscripcion === c.id ? null : c.id)
                }
                className="text-xs opacity-40 hover:opacity-100"
              >
                {verTranscripcion === c.id ? "Ocultar" : "Transcripción"}
              </button>
              <button
                onClick={() => resumir(c.id)}
                disabled={resumiendo === c.id}
                className="text-xs opacity-40 hover:opacity-100"
              >
                {resumiendo === c.id
                  ? "Resumiendo…"
                  : c.summary
                    ? "Rehacer resumen"
                    : "Resumir con IA"}
              </button>
              <button
                onClick={() => borrar(c.id)}
                className="text-xs opacity-40 hover:opacity-100"
              >
                Borrar
              </button>
            </div>

            {c.summary && (
              <p className="mt-2 whitespace-pre-wrap rounded-lg bg-surface p-3 text-sm">
                {c.summary}
              </p>
            )}
            {verTranscripcion === c.id && (
              <p className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border p-3 text-xs opacity-70">
                {c.transcript}
              </p>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}
