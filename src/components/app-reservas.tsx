"use client";

import { createClient } from "@/lib/supabase/client";
import { localToday } from "@/lib/dates";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type {
  AvailableGroupSession,
  BookingSettings,
  PackUse,
  SessionPack,
} from "@/lib/types";
import { Hourglass, MapPin, Monitor, Ticket } from "lucide-react";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });

// RSV-03/04: la app del cliente — reservar plaza, lista de espera con
// posición, cancelar dentro del plazo y saldo del bono.
export function AppReservas({
  sessions,
  packs,
  uses,
  settings,
  nowMs,
}: {
  sessions: AvailableGroupSession[];
  packs: SessionPack[];
  uses: PackUse[];
  settings: BookingSettings | null;
  // Hora de la petición, leída en el servidor: así el HTML y la hidratación deciden
  // igual qué reservas se pueden cancelar. Se renueva con router.refresh().
  nowMs: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const minCancelH = settings?.min_cancel_hours ?? 0;
  const today = localToday();
  const activePacks = packs
    .map((p) => ({
      ...p,
      left: p.total_uses - uses.filter((u) => u.pack_id === p.id).length,
    }))
    .filter((p) => p.left > 0 && (!p.expires_at || p.expires_at >= today));

  const mine = sessions.filter((s) => s.my_status === "reservada");
  const waiting = sessions.filter((s) => s.my_status === "lista_espera");
  const available = sessions.filter((s) => !s.my_status);

  const canCancel = (s: AvailableGroupSession) =>
    new Date(s.starts_at).getTime() - nowMs >= minCancelH * 3_600_000;

  async function book(sessionId: string) {
    setBusy(true);
    setError(null);
    setInfo(null);
    const { data, error } = await createClient().rpc("book_group_session", {
      p_session: sessionId,
    });
    setBusy(false);
    if (error) {
      setError("No se pudo reservar. Inténtalo de nuevo.");
      return;
    }
    setInfo(
      data === "lista_espera"
        ? "La sesión está completa: estás en la lista de espera. Te avisaremos si se libera una plaza."
        : "¡Plaza reservada!"
    );
    router.refresh();
  }

  async function cancel(bookingId: string) {
    if (!confirm("¿Cancelar tu reserva?")) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    const res = await fetch("/api/reservas/cancelar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ booking_id: bookingId }),
    });
    setBusy(false);
    if (!res.ok) {
      setError("No se pudo cancelar (puede que esté fuera de plazo).");
      return;
    }
    setInfo("Reserva cancelada.");
    router.refresh();
  }

  async function leaveWaitlist(sessionId: string) {
    setBusy(true);
    setError(null);
    await createClient().rpc("leave_session_waitlist", {
      p_session: sessionId,
    });
    setBusy(false);
    router.refresh();
  }

  function sessionCard(
    s: AvailableGroupSession,
    action: React.ReactNode,
    extra?: React.ReactNode
  ) {
    return (
      <div
        key={s.id}
        className="space-y-1.5 rounded-xl border border-border  p-3 text-sm"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-medium">
              {s.kind === "online" ? <Monitor className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> : <MapPin className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />} {s.title}
            </p>
            <p className="text-xs opacity-60">
              {fmt(s.starts_at)} · {s.duration_min} min · {s.coach_name}
            </p>
            {s.kind === "presencial" && s.location && (
              <p className="text-xs opacity-60">{s.location}</p>
            )}
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
              s.booked >= s.capacity
                ? "bg-warning-wash border border-warning/30 text-warning-ink"
                : "border border-border  opacity-70"
            }`}
          >
            {s.booked >= s.capacity
              ? "Completa"
              : `${s.capacity - s.booked} plazas`}
          </span>
        </div>
        {s.description && <p className="text-xs opacity-70">{s.description}</p>}
        {extra}
        {action}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-semibold">Reservas</h1>

      {activePacks.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {activePacks.map((p) => (
            <span
              key={p.id}
              className="rounded-full bg-accent-soft px-3 py-1 text-xs text-accent-strong"
            >
              <Ticket className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> {p.name}: te quedan <b>{p.left}</b> de {p.total_uses}
              {p.expires_at &&
                ` (hasta ${new Date(p.expires_at).toLocaleDateString("es-ES")})`}
            </span>
          ))}
        </div>
      )}

      {error && <p className="text-sm text-danger">{error}</p>}
      {info && <p className="text-sm text-success">{info}</p>}

      {mine.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium opacity-70">Mis reservas</h2>
          {mine.map((s) =>
            sessionCard(
              s,
              <div className="flex items-center justify-between gap-2 pt-1">
                {canCancel(s) ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => cancel(s.my_booking_id!)}
                    className="text-xs opacity-60 hover:opacity-100"
                  >
                    Cancelar reserva
                  </button>
                ) : (
                  <span className="text-xs opacity-50">
                    Ya no se puede cancelar (menos de {minCancelH} h)
                  </span>
                )}
                <span className="text-xs opacity-50">
                  Para reprogramar: cancela y reserva otra sesión
                </span>
              </div>,
              s.kind === "online" && s.meet_link ? (
                <a
                  href={s.meet_link}
                  target="_blank"
                  rel="noreferrer"
                  className="block text-xs text-accent-strong underline"
                >
                  Enlace de la sesión
                </a>
              ) : undefined
            )
          )}
        </section>
      )}

      {waiting.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium opacity-70">Lista de espera</h2>
          {waiting.map((s) =>
            sessionCard(
              s,
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-xs opacity-60">
                  <Hourglass className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Posición {s.waitlist_pos ?? "—"} — te avisaremos si se
                  libera una plaza
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => leaveWaitlist(s.id)}
                  className="text-xs opacity-60 hover:opacity-100"
                >
                  Salir
                </button>
              </div>
            )
          )}
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-medium opacity-70">Sesiones disponibles</h2>
        {available.length === 0 && (
          <p className="py-4 text-center text-sm opacity-60">
            No hay sesiones disponibles ahora mismo.
          </p>
        )}
        {available.map((s) =>
          sessionCard(
            s,
            <button
              type="button"
              disabled={busy}
              onClick={() => book(s.id)}
              className={`w-full rounded-button py-1.5 text-sm font-medium ${
                s.booked >= s.capacity
                  ? "border border-border"
                  : "bg-action text-action-ink"
              }`}
            >
              {s.booked >= s.capacity
                ? "Apuntarme a la lista de espera"
                : "Reservar plaza"}
            </button>
          )
        )}
      </section>
    </div>
  );
}
