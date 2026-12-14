"use client";

import { createClient } from "@/lib/supabase/client";
import { localToday } from "@/lib/dates";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Client, HealthOverride } from "@/lib/types";
import { HEALTH_DOT, HEALTH_LABELS } from "@/lib/crm";

const OPCIONES: HealthOverride[] = [
  "azul",
  "verde",
  "ambar",
  "rojo",
  "blanco",
];

// Forzar el color del semáforo cuando sabes algo que los datos no dicen: está de
// vacaciones y por eso no entrena, o al revés — los números salen bien pero en la
// última llamada dijo que lo deja. El cálculo sigue corriendo por debajo
// (health_detail.auto_level) para no dejar de enterarte de si empeora.
export function HealthOverrideControl({ client }: { client: Client }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [nivel, setNivel] = useState<HealthOverride>(
    client.health_override ?? "verde"
  );
  const [motivo, setMotivo] = useState(client.health_override_reason);
  const [hasta, setHasta] = useState(client.health_override_until ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const supabase = createClient();

  const auto = client.health_detail.auto_level;

  async function guardar() {
    if (!motivo.trim()) {
      setError("Pon un motivo: dentro de tres meses nadie recordará por qué.");
      return;
    }
    setBusy(true);
    setError(null);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    // el semáforo vive en client_internal (lib/client-internal), no en clients
    const { data, error } = await supabase
      .from("client_internal")
      .update({
        health_override: nivel,
        health_override_reason: motivo.trim(),
        health_override_by: user?.id ?? null,
        health_override_at: new Date().toISOString(),
        health_override_until: hasta || null,
        // efecto inmediato; el cron lo confirmará esta noche
        health_level: nivel,
        at_risk: nivel === "rojo",
      })
      .eq("client_id", client.id)
      .select("client_id");
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    // sin filas: la RLS no deja (o falta la fila interna); no darlo por guardado
    if (!data.length) {
      setError("No se ha podido guardar el color.");
      return;
    }
    setAbierto(false);
    router.refresh();
  }

  async function quitar() {
    setBusy(true);
    setError(null);
    const { data, error } = await supabase
      .from("client_internal")
      .update({
        health_override: null,
        health_override_reason: "",
        health_override_by: null,
        health_override_at: null,
        health_override_until: null,
        // vuelve al color calculado sin esperar al cron
        health_level: auto ?? client.health_level,
        at_risk: (auto ?? client.health_level) === "rojo",
      })
      .eq("client_id", client.id)
      .select("client_id");
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    // sin filas: la RLS no deja (o falta la fila interna); no darlo por guardado
    if (!data.length) {
      setError("No se ha podido guardar el color.");
      return;
    }
    setAbierto(false);
    router.refresh();
  }

  if (client.health_override) {
    const caducado = client.health_override_until;
    return (
      <div className="space-y-1.5 rounded-lg border border-dashed border-border px-3 py-2 text-sm">
        <p>
          «{client.health_override_reason}»
          {caducado &&
            ` · hasta el ${new Date(caducado).toLocaleDateString("es-ES")}`}
        </p>
        {auto && auto !== client.health_override && (
          <p className="flex items-center gap-1.5 text-xs opacity-60">
            Por datos saldría
            <span className={`size-2 rounded-full ${HEALTH_DOT[auto]}`} />
            {HEALTH_LABELS[auto].toLowerCase()}
          </p>
        )}
        <button
          onClick={quitar}
          disabled={busy}
          className="text-xs underline opacity-70 hover:opacity-100 disabled:opacity-40"
        >
          {busy ? "Quitando…" : "Quitar y volver al automático"}
        </button>
        {error && <p className="text-xs text-danger">{error}</p>}
      </div>
    );
  }

  if (!abierto) {
    return (
      <button
        onClick={() => setAbierto(true)}
        className="text-xs underline opacity-60 hover:opacity-100"
      >
        Poner el color a mano
      </button>
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-dashed border-border px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        {OPCIONES.map((o) => (
          <button
            key={o}
            onClick={() => setNivel(o)}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
              nivel === o
                ? "border-current font-medium"
                : "border-transparent opacity-60 hover:opacity-100"
            }`}
          >
            <span className={`size-2 rounded-full ${HEALTH_DOT[o]}`} />
            {HEALTH_LABELS[o]}
          </button>
        ))}
      </div>
      <input
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        placeholder="Motivo (obligatorio): de vacaciones hasta el 20…"
        className="w-full rounded-lg border border-border bg-transparent px-2 py-1.5 text-sm outline-none"
      />
      <label className="flex flex-wrap items-center gap-2 text-xs opacity-70">
        Caduca el
        <input
          type="date"
          value={hasta}
          min={localToday()}
          onChange={(e) => setHasta(e.target.value)}
          className="rounded-lg border border-border bg-background px-2 py-1"
        />
        <span>si lo dejas vacío no caduca nunca</span>
      </label>
      <div className="flex gap-2">
        <button
          onClick={guardar}
          disabled={busy}
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-50"
        >
          {busy ? "Guardando…" : "Guardar"}
        </button>
        <button
          onClick={() => {
            setAbierto(false);
            setError(null);
          }}
          className="rounded-button border border-border px-3 py-1.5 text-sm"
        >
          Cancelar
        </button>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
