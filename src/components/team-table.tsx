"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AppRole, Profile } from "@/lib/types";
import { CalendarDays, KeyRound, Shield, User } from "lucide-react";
import { cell, row, Table, TableHead } from "@/components/table-head";

const ROLES: AppRole[] = ["admin", "comercial", "coach"];

export function TeamTable({
  members,
  myId,
}: {
  members: Profile[];
  myId: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  // rol elegido mientras el servidor aún no ha refrescado la lista
  const [pending, setPending] = useState<Record<string, AppRole>>({});

  async function resendAccess(id: string) {
    setError(null);
    setSent(null);
    setSending(id);
    const res = await fetch("/api/equipo/acceso", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: id }),
    });
    const data = await res.json().catch(() => ({}));
    setSending(null);
    if (!res.ok || !data.email_enviado) {
      setError("No se ha podido enviar el acceso.");
      return;
    }
    setSent(id);
  }

  async function changeRole(id: string, role: AppRole) {
    setError(null);
    setPending((prev) => ({ ...prev, [id]: role }));
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update({ role })
      .eq("id", id);
    if (error) {
      setError(error.message);
      setPending((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      return;
    }
    router.refresh();
  }

  return (
    // fragmento porque el aviso de error va fuera de la tarjeta de la tabla
    <>
      <Table>
        <TableHead
          cols={[
            { label: "Nombre", icon: User, className: "w-full" },
            { label: "Rol", icon: Shield },
            { label: "Alta", icon: CalendarDays },
            { label: "Acceso", icon: KeyRound },
          ]}
        />
        <tbody>
          {members.map((m) => (
            <tr key={m.id} className={row}>
              <td className={cell}>
                {m.full_name || <span className="text-faint">Sin nombre</span>}
                {m.id === myId && <span className="text-muted"> (tú)</span>}
              </td>
              <td className={cell}>
                <select
                  value={pending[m.id] ?? m.role}
                  disabled={m.id === myId}
                  onChange={(e) => changeRole(m.id, e.target.value as AppRole)}
                  className="rounded-button border border-line-strong bg-card px-2 py-1"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </td>
              <td className={`whitespace-nowrap text-muted ${cell}`}>
                {new Date(m.created_at).toLocaleDateString("es-ES")}
              </td>
              <td className={`whitespace-nowrap ${cell}`}>
                {m.id === myId ? (
                  <span className="text-faint">—</span>
                ) : sent === m.id ? (
                  <span className="text-success">Enviado ✓</span>
                ) : (
                  <button
                    onClick={() => resendAccess(m.id)}
                    disabled={sending === m.id}
                    className="text-muted underline hover:text-foreground disabled:opacity-30"
                  >
                    {sending === m.id ? "Enviando…" : "Reenviar acceso"}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      {error && <p className="py-2 text-sm text-danger">{error}</p>}
    </>
  );
}
