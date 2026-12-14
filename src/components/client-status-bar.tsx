"use client";

import { createClient } from "@/lib/supabase/client";
import { localToday } from "@/lib/dates";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Client, ClientStatus, Profile } from "@/lib/types";
import { CLIENT_STATUS_LABELS } from "@/lib/crm";

// Estado y coach del cliente, en la cabecera de la ficha. Guardan al instante.
export function ClientStatusBar({
  client,
  coaches,
  canManage,
}: {
  client: Client;
  coaches: Profile[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  // Congelar (lesión, viaje...): al elegir "Pausado" se pide hasta cuándo
  // antes de guardar; el resto de estados guardan al instante.
  const [pausePicker, setPausePicker] = useState(false);
  const [pauseDate, setPauseDate] = useState(client.paused_until ?? "");
  const supabase = createClient();

  async function setStatus(status: ClientStatus) {
    setError(null);
    if (status === "pausado") {
      setPausePicker(true);
      return;
    }
    setPausePicker(false);
    const { error } = await supabase
      .from("clients")
      .update({ status, paused_until: null })
      .eq("id", client.id);
    if (error) setError(error.message);
    router.refresh();
  }

  async function savePause(date: string) {
    if (!date) return;
    setError(null);
    const { error } = await supabase
      .from("clients")
      .update({ status: "pausado", paused_until: date })
      .eq("id", client.id);
    // si falla, el selector de fecha se queda abierto con el aviso al lado
    if (error) return setError(error.message);
    setPausePicker(false);
    router.refresh();
  }

  // assign_coach() asigna, pasa 'por_asignar' a 'activo' y avisa al coach en una
  // sola transacción: o todo o nada.
  async function assignCoach(coachId: string) {
    setError(null);
    const { error } = await supabase.rpc("assign_coach", {
      p_client: client.id,
      p_coach: coachId || null,
    });
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <label className="flex items-center gap-2">
        <span className="text-xs opacity-60">Estado</span>
        <select
          value={pausePicker ? "pausado" : client.status}
          onChange={(e) => setStatus(e.target.value as ClientStatus)}
          className="rounded-lg border border-border bg-background px-2 py-1.5"
        >
          {Object.entries(CLIENT_STATUS_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      {(pausePicker || client.status === "pausado") && (
        <label className="flex items-center gap-2">
          <span className="text-xs opacity-60">Hasta</span>
          <input
            type="date"
            value={pauseDate}
            min={localToday()}
            onChange={(e) => {
              setPauseDate(e.target.value);
              // ya estaba pausado: cambiar la fecha guarda al instante
              if (!pausePicker && e.target.value) savePause(e.target.value);
            }}
            className="rounded-lg border border-border bg-background px-2 py-1.5"
          />
          {pausePicker && (
            <button
              onClick={() => savePause(pauseDate)}
              disabled={!pauseDate}
              className="rounded-button bg-action px-3 py-1.5 font-medium text-action-ink disabled:opacity-50"
            >
              Congelar
            </button>
          )}
        </label>
      )}
      {canManage && (
        <label className="flex items-center gap-2">
          <span className="text-xs opacity-60">Coach</span>
          <select
            value={client.coach_id ?? ""}
            onChange={(e) => assignCoach(e.target.value)}
            className="rounded-lg border border-border bg-background px-2 py-1.5"
          >
            <option value="">Sin asignar</option>
            {coaches.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </select>
        </label>
      )}
      {client.whatsapp_group && (
        <a
          href={client.whatsapp_group}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-lg bg-success-wash border border-success/30 px-3 py-1.5 font-medium text-success-ink"
        >
          Grupo de WhatsApp
        </a>
      )}
      {error && <p className="w-full text-sm text-danger">{error}</p>}
    </div>
  );
}
