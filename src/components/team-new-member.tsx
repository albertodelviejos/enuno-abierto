"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AppRole } from "@/lib/types";

const ROLES: AppRole[] = ["coach", "comercial", "admin"];

const ERRORES: Record<string, string> = {
  bad_request: "Revisa el nombre y el email.",
  forbidden: "Solo un admin puede dar de alta al equipo.",
  es_cliente: "Ese email ya es de un cliente, no puede ser del equipo.",
  no_disponible:
    "No se puede dar de alta ese email. Si la persona ya tiene cuenta en EnUno, escríbenos a soporte.",
};

// EQP-04: alta de un miembro del equipo desde el panel. El coach no se registra
// solo: se le crea la cuenta ya vinculada a este negocio y recibe por email un
// enlace de acceso.
export function TeamNewMember() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AppRole>("coach");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);
    const res = await fetch("/api/equipo/crear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ full_name: fullName, email, role }),
    });
    const data = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) {
      setError(ERRORES[data?.error] ?? "No se ha podido crear la cuenta.");
      return;
    }
    setInfo(
      data.email_enviado
        ? `${fullName} ya puede entrar: le hemos enviado el acceso a ${email}.`
        : `${fullName} está dado de alta, pero no hemos podido enviarle el email. Reenvíale el acceso desde la tabla.`
    );
    setFullName("");
    setEmail("");
    setRole("coach");
    setOpen(false);
    router.refresh();
  }

  if (!open) {
    return (
      <div className="space-y-2">
        <button
          onClick={() => setOpen(true)}
          className="rounded-button bg-action px-3 py-2 text-sm font-medium text-action-ink"
        >
          Añadir miembro
        </button>
        {info && <p className="text-sm text-success">{info}</p>}
      </div>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-xl border border-border p-4"
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block space-y-1 text-sm">
          <span className="text-xs opacity-60">Nombre completo</span>
          <input
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none"
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-xs opacity-60">Email</span>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none"
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-xs opacity-60">Rol</span>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as AppRole)}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={loading}
          className="rounded-button bg-action px-3 py-2 text-sm font-medium text-action-ink disabled:opacity-50"
        >
          {loading ? "Creando…" : "Crear y enviar acceso"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-sm opacity-60 hover:opacity-100"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
