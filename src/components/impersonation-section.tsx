"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Profile } from "@/lib/types";
import { Eye } from "lucide-react";

// EQP-03: entrar como otro miembro (auditado). Volver = salir y entrar de nuevo.
export function ImpersonationSection({
  team,
  audits,
}: {
  team: Profile[];
  audits: { admin: string; target: string; at: string }[];
}) {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function impersonate() {
    setError(null);
    setBusy(true);
    const res = await fetch("/api/equipo/impersonate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: userId }),
    });
    if (!res.ok) {
      setBusy(false);
      const { error: code } = await res.json().catch(() => ({ error: "" }));
      setError(
        code === "multi_account"
          ? "No se puede entrar como esta persona: también tiene cuenta en otro negocio."
          : code === "forbidden"
            ? "No se puede entrar como este usuario."
            : "No se pudo impersonar."
      );
      return;
    }
    const { token_hash } = await res.json();
    const { error } = await createClient().auth.verifyOtp({
      type: "email",
      token_hash,
    });
    setBusy(false);
    if (error) {
      setError("No se pudo iniciar la sesión del miembro.");
      return;
    }
    router.push("/panel");
    router.refresh();
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-medium">Impersonación</h2>
        <p className="text-sm opacity-60">
          Entra al panel de un miembro para ver lo que ve. Queda auditado. Para
          volver a tu cuenta: Salir y entrar de nuevo.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="space-y-1 text-sm">
          <span className="block text-xs opacity-60">Miembro</span>
          <select
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            className="w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none"
          >
            <option value="">Miembro…</option>
            {team.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name || "Sin nombre"} ({t.role})
              </option>
            ))}
          </select>
        </label>
        <button
          onClick={impersonate}
          disabled={!userId || busy}
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-40"
        >
          {busy ? "Entrando…" : "Entrar como este miembro"}
        </button>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      {audits.length > 0 && (
        <div className="text-xs opacity-60">
          {audits.map((a, i) => (
            <p key={i}>
              <Eye className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> {a.admin} entró como {a.target} —{" "}
              {new Date(a.at).toLocaleString("es-ES")}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
