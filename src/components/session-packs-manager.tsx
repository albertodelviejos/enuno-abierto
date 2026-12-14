"use client";

import { createClient } from "@/lib/supabase/client";
import { localToday } from "@/lib/dates";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PackUse, SessionPack } from "@/lib/types";
import { Ticket } from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none";

// RSV-04: bonos de sesiones — asignación manual y saldo por cliente. Cada
// reserva marcada como asistida descuenta un uso automáticamente.
export function SessionPacksManager({
  packs,
  uses,
  clients,
}: {
  packs: SessionPack[];
  uses: PackUse[];
  clients: { id: string; full_name: string }[];
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    client_id: "",
    name: "Bono de sesiones",
    total_uses: "10",
    expires_at: "",
  });
  const [error, setError] = useState<string | null>(null);

  const usedOf = (packId: string) =>
    uses.filter((u) => u.pack_id === packId).length;
  const clientName = (id: string) =>
    clients.find((c) => c.id === id)?.full_name || "—";

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await createClient().from("session_packs").insert({
      client_id: form.client_id,
      name: form.name || "Bono de sesiones",
      total_uses: parseInt(form.total_uses) || 1,
      expires_at: form.expires_at || null,
    });
    if (error) {
      setError("No se pudo crear el bono.");
      return;
    }
    setForm((f) => ({ ...f, client_id: "", expires_at: "" }));
    router.refresh();
  }

  async function remove(packId: string) {
    if (!confirm("¿Eliminar el bono? Se perderá su histórico de usos.")) return;
    const { error } = await createClient()
      .from("session_packs")
      .delete()
      .eq("id", packId);
    if (error) {
      setError("No se pudo eliminar.");
      return;
    }
    router.refresh();
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-medium">Bonos de sesiones</h2>
        <p className="text-sm opacity-60">
          Paquetes de N sesiones por cliente. Al marcar la asistencia de una
          reserva se descuenta un uso del bono vigente.
        </p>
      </div>

      <form onSubmit={create} className="flex flex-wrap items-end gap-2">
        <label className="space-y-1 text-sm">
          <span className="block text-xs opacity-60">Cliente</span>
          <select
            required
            value={form.client_id}
            onChange={(e) =>
              setForm((f) => ({ ...f, client_id: e.target.value }))
            }
            className={inputCls}
          >
            <option value="">Cliente…</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="block text-xs opacity-60">Nombre</span>
          <input
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            className={`${inputCls} w-40`}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block text-xs opacity-60">Sesiones</span>
          <input
            type="number"
            min={1}
            required
            value={form.total_uses}
            onChange={(e) =>
              setForm((f) => ({ ...f, total_uses: e.target.value }))
            }
            className={`${inputCls} w-20`}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block text-xs opacity-60">Caduca (opcional)</span>
          <input
            type="date"
            value={form.expires_at}
            onChange={(e) =>
              setForm((f) => ({ ...f, expires_at: e.target.value }))
            }
            className={inputCls}
          />
        </label>
        <button
          type="submit"
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          Asignar
        </button>
      </form>
      {error && <p className="text-sm text-danger">{error}</p>}

      <ul className="space-y-1.5 text-sm">
        {packs.map((p) => {
          const used = usedOf(p.id);
          const left = p.total_uses - used;
          const expired =
            p.expires_at !== null &&
            p.expires_at < localToday();
          return (
            <li
              key={p.id}
              className={`flex flex-wrap items-center gap-2 rounded-xl border border-border  px-3 py-2 ${
                expired || left <= 0 ? "opacity-50" : ""
              }`}
            >
              <span className="font-medium"><Ticket className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> {clientName(p.client_id)}</span>
              <span className="opacity-60">{p.name}</span>
              <span
                className={`ml-auto ${left <= 0 ? "text-danger" : ""}`}
              >
                {left}/{p.total_uses} restantes
              </span>
              {p.expires_at && (
                <span className="text-xs opacity-60">
                  {expired ? "Caducado" : "caduca"}{" "}
                  {new Date(p.expires_at).toLocaleDateString("es-ES")}
                </span>
              )}
              <button
                type="button"
                onClick={() => remove(p.id)}
                className="text-xs opacity-50 hover:opacity-100"
              >
                Eliminar
              </button>
            </li>
          );
        })}
        {packs.length === 0 && (
          <li className="text-sm opacity-60">Sin bonos asignados.</li>
        )}
      </ul>
    </section>
  );
}
