"use client";

import Link from "next/link";
import { useState } from "react";
import { Bot, Save, Sparkles } from "lucide-react";

// APP-06: foto de la pizarra o texto -> la IA transcribe y adapta según bloqueos
export function WodAdapter() {
  const [text, setText] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [output, setOutput] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function onFile(file: File | null) {
    if (!file) return setImage(null);
    const reader = new FileReader();
    reader.onload = () => setImage(reader.result as string);
    reader.readAsDataURL(file);
  }

  async function adapt() {
    setError(null);
    setSaved(false);
    setBusy(true);
    const res = await fetch("/api/ia", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "wod", text, image }),
    });
    setBusy(false);
    if (!res.ok) {
      setError("No se pudo adaptar el WOD. Inténtalo de nuevo.");
      return;
    }
    const { output } = await res.json();
    setOutput(output);
  }

  async function saveAsSession() {
    setError(null);
    const res = await fetch("/api/ia", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "wod_save", text: output }),
    });
    if (!res.ok) {
      setError("No se pudo guardar.");
      return;
    }
    setSaved(true);
  }

  return (
    <div className="space-y-4">
      <Link href="/app" className="text-sm opacity-60 hover:opacity-100">
        ← Mi plan
      </Link>
      <h1 className="text-xl font-semibold">Adaptar WOD <Bot className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /></h1>
      <p className="text-sm opacity-70">
        Haz una foto a la pizarra del box (o pega el WOD) y te lo devuelvo
        adaptado a tus limitaciones.
      </p>

      <label className="block">
        <span className="mb-1 block text-xs opacity-60">Foto de la pizarra</span>
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => onFile(e.target.files?.[0] ?? null)}
          className="w-full text-sm"
        />
      </label>
      {image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="WOD" className="max-h-64 rounded-xl" />
      )}

      <textarea
        placeholder="…o pega aquí el WOD en texto"
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none"
      />

      <button
        onClick={adapt}
        disabled={busy || (!text.trim() && !image)}
        className="w-full rounded-button bg-action py-2 text-sm font-medium text-action-ink disabled:opacity-40"
      >
        {busy ? "Adaptando con IA…" : <><Sparkles className="inline h-4 w-4 align-[-3px]" aria-hidden="true" /> Adaptar a mis limitaciones</>}
      </button>
      {error && <p className="text-sm text-danger">{error}</p>}

      {output && (
        <div className="space-y-3">
          <p className="whitespace-pre-wrap rounded-xl bg-surface p-4 text-sm">
            {output}
          </p>
          {saved ? (
            <p className="text-center text-sm text-success">
              Guardado en tu plan de hoy ✓
            </p>
          ) : (
            <button
              onClick={saveAsSession}
              className="w-full rounded-button border border-border py-2 text-sm font-medium"
            >
              <Save className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Guardar como sesión de hoy
            </button>
          )}
        </div>
      )}
    </div>
  );
}
