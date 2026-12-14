"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Client } from "@/lib/types";

const inputCls =
  "w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none";

export function AppPerfilForm({ client }: { client: Client }) {
  const router = useRouter();
  const [form, setForm] = useState({
    phone: client.phone,
    tax_name: client.tax_name,
    tax_id: client.tax_id,
    tax_address: client.tax_address,
    daily_reminder: client.daily_reminder,
  });
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const { error } = await createClient().rpc("update_my_profile", {
      p_phone: form.phone,
      p_tax_name: form.tax_name,
      p_tax_id: form.tax_id,
      p_tax_address: form.tax_address,
      p_daily_reminder: form.daily_reminder,
    });
    if (error) {
      setError("No se pudo guardar. Inténtalo de nuevo.");
      return;
    }
    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <label className="block text-sm">
        <span className="text-xs opacity-60">Teléfono</span>
        <input
          value={form.phone}
          onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
          className={inputCls}
        />
      </label>

      {/* Datos de facturación ocultados en la app de cliente (se conservan en BD;
          el RPC sigue enviando los valores existentes sin modificarlos). */}

      <label className="flex items-center gap-2 pt-2 text-sm">
        <input
          type="checkbox"
          checked={form.daily_reminder}
          onChange={(e) =>
            setForm((f) => ({ ...f, daily_reminder: e.target.checked }))
          }
        />
        Recordatorio diario por email con las tareas del día (7:00)
      </label>

      {error && <p className="text-sm text-danger">{error}</p>}
      {saved && <p className="text-sm text-success">Guardado ✓</p>}
      <button
        type="submit"
        className="w-full rounded-button bg-action py-2 text-sm font-medium text-action-ink"
      >
        Guardar
      </button>
    </form>
  );
}
