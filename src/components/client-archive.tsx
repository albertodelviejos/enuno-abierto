"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Client } from "@/lib/types";
import { Archive } from "lucide-react";

// Archivar es la baja de un cliente. No borra: un DELETE se llevaría por delante
// entrenos, check-ins, planes y fotos (22 tablas en cascada) y dejaría los pagos
// sin cliente, que es justo por donde business_kpis atribuye la facturación.
// Archivado = fuera de la operativa y sin acceso a la app, con todo su histórico
// intacto y reversible. Solo admin.
// place="aviso" va arriba del todo (solo si está archivado, con el botón de
// restaurar); place="accion" es el botón de archivar, al final de la ficha para
// que no esté al alcance de un clic distraído.
export function ClientArchive({
  client,
  place,
}: {
  client: Client;
  place: "aviso" | "accion";
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const supabase = createClient();

  async function archive() {
    const ok = window.confirm(
      `¿Archivar a ${client.full_name}?\n\n` +
        "Dejará de aparecer en el panel, en mensajes, en reuniones y en reservas, " +
        "no recibirá más recordatorios y no podrá entrar en su app.\n\n" +
        "No se borra nada: su histórico y sus pagos siguen contando en la " +
        "facturación, y puedes restaurarlo cuando quieras."
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("clients")
      .update({
        archived_at: new Date().toISOString(),
        archived_by: user?.id ?? null,
      })
      .eq("id", client.id);
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
  }

  async function restore() {
    setBusy(true);
    setError(null);
    const { error } = await supabase
      .from("clients")
      .update({ archived_at: null, archived_by: null })
      .eq("id", client.id);
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
  }

  const archivado = client.archived_at !== null;
  if (place === "aviso" && !archivado) return null;
  if (place === "accion" && archivado) return null;

  if (client.archived_at) {
    return (
      <div className="space-y-2 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm">
        <p>
          <b className="text-warning"><Archive className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Cliente archivado</b>{" "}
          el {new Date(client.archived_at).toLocaleDateString("es-ES")}. No aparece en
          el panel ni en la operativa, y no puede entrar en su app. Su histórico está
          intacto.
        </p>
        <button
          onClick={restore}
          disabled={busy}
          className="rounded-button bg-action px-3 py-1.5 font-medium text-action-ink disabled:opacity-50"
        >
          {busy ? "Restaurando…" : "Restaurar cliente"}
        </button>
        {error && <p className="text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <div className="text-sm">
      <button
        onClick={archive}
        disabled={busy}
        className="rounded-button border border-border px-3 py-1.5 opacity-70 hover:bg-hovered hover:opacity-100 disabled:opacity-50"
      >
        {busy ? "Archivando…" : "Archivar cliente"}
      </button>
      {error && <p className="mt-1 text-danger">{error}</p>}
    </div>
  );
}
