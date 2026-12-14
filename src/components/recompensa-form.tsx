"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";

// Fase 5 (RET-03): la recompensa por referir es texto libre configurable
// (solo admin por RLS); se muestra al cliente en /app/perfil.
export function RecompensaForm({ reward }: { reward: string }) {
  const router = useRouter();
  const [value, setValue] = useState(reward);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const { error } = await createClient()
      .from("referral_settings")
      .update({ reward: value.trim() });
    if (error) {
      setError("No se pudo guardar.");
      return;
    }
    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={save} className="flex flex-wrap items-center gap-2 text-sm">
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Recompensa por referir (p. ej. «1 mes gratis para los dos»)"
        className="min-w-64 flex-1 rounded-lg border border-border bg-transparent px-3 py-2 outline-none"
      />
      <button
        type="submit"
        className="rounded-button bg-action px-3 py-2 font-medium text-action-ink"
      >
        Guardar
      </button>
      {saved && <span className="text-success">Guardado ✓</span>}
      {error && <span className="text-danger">{error}</span>}
    </form>
  );
}
