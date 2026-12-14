"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Hourglass, MapPin, Monitor, Ticket, User } from "lucide-react";
import type {
  BookingSettings,
  GroupSession,
  Profile,
  Program,
  SessionRosterEntry,
} from "@/lib/types";

const inputCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("es-ES", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

// RSV-02: crear sesiones grupales (sueltas y recurrentes) y gestionar
// asistentes, asistencia y lista de espera de cada sesión.
export function GroupSessionsManager({
  sessions,
  counts,
  coaches,
  programs,
  clients,
  settings,
  nowMs,
}: {
  sessions: GroupSession[];
  counts: { session_id: string; booked: number; waiting: number }[];
  coaches: Profile[];
  programs: Program[];
  clients: { id: string; full_name: string }[];
  settings: BookingSettings | null;
  // Hora de la petición, leída en el servidor: así el HTML y la hidratación separan
  // igual las sesiones próximas de las pasadas. Se renueva con router.refresh().
  nowMs: number;
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    title: "",
    kind: "presencial",
    location: "",
    meet_link: "",
    coach_id: "",
    program_id: "",
    date: "",
    duration_min: "60",
    capacity: "10",
    weeks: "1",
  });
  const [error, setError] = useState<string | null>(null);
  const [showPast, setShowPast] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [roster, setRoster] = useState<SessionRosterEntry[]>([]);
  const [addClient, setAddClient] = useState("");
  const [busy, setBusy] = useState(false);

  const countOf = (id: string) =>
    counts.find((c) => c.session_id === id) ?? { booked: 0, waiting: 0 };

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const weeks = Math.min(Math.max(parseInt(form.weeks) || 1, 1), 26);
    const seriesId = weeks > 1 ? crypto.randomUUID() : null;
    const base = new Date(form.date);
    const rows = Array.from({ length: weeks }, (_, i) => ({
      title: form.title,
      kind: form.kind,
      location: form.kind === "presencial" ? form.location : "",
      meet_link: form.kind === "online" ? form.meet_link : "",
      coach_id: form.coach_id,
      program_id: form.program_id || null,
      starts_at: new Date(base.getTime() + i * 7 * 86_400_000).toISOString(),
      duration_min: parseInt(form.duration_min) || 60,
      capacity: parseInt(form.capacity) || 10,
      series_id: seriesId,
    }));
    const { error } = await createClient().from("group_sessions").insert(rows);
    if (error) {
      setError("No se pudo crear la sesión.");
      return;
    }
    setForm((f) => ({ ...f, title: "", date: "" }));
    router.refresh();
  }

  async function loadRoster(sessionId: string) {
    if (open === sessionId) {
      setOpen(null);
      return;
    }
    setOpen(sessionId);
    setRoster([]);
    const { data } = await createClient().rpc("session_roster", {
      p_session: sessionId,
    });
    setRoster(data ?? []);
  }

  async function refreshRoster(sessionId: string) {
    const { data } = await createClient().rpc("session_roster", {
      p_session: sessionId,
    });
    setRoster(data ?? []);
    router.refresh();
  }

  async function book(sessionId: string) {
    if (!addClient) return;
    setBusy(true);
    setError(null);
    const { error } = await createClient().rpc("book_group_session", {
      p_session: sessionId,
      p_client: addClient,
    });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    setAddClient("");
    await refreshRoster(sessionId);
  }

  async function cancelBooking(sessionId: string, bookingId: string) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/reservas/cancelar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ booking_id: bookingId }),
    });
    setBusy(false);
    if (!res.ok) {
      setError("No se pudo cancelar la reserva.");
      return;
    }
    await refreshRoster(sessionId);
  }

  async function removeFromWaitlist(sessionId: string, clientId: string) {
    await createClient().rpc("leave_session_waitlist", {
      p_session: sessionId,
      p_client: clientId,
    });
    await refreshRoster(sessionId);
  }

  async function attendance(sessionId: string, bookingId: string, status: string) {
    const { error } = await createClient().rpc("set_booking_attendance", {
      p_booking: bookingId,
      p_status: status,
    });
    if (error) setError("No se pudo marcar la asistencia.");
    await refreshRoster(sessionId);
  }

  async function cancelSession(sessionId: string) {
    if (!confirm("¿Cancelar la sesión? Se avisará por email a los reservados."))
      return;
    setBusy(true);
    const res = await fetch("/api/reservas/cancelar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId }),
    });
    setBusy(false);
    if (!res.ok) {
      setError("No se pudo cancelar la sesión.");
      return;
    }
    setOpen(null);
    router.refresh();
  }

  const visible = sessions.filter((s) =>
    showPast ? true : new Date(s.starts_at).getTime() >= nowMs || s.canceled_at === null
  );
  const upcoming = visible.filter(
    (s) => new Date(s.starts_at).getTime() >= nowMs
  );
  const past = visible.filter((s) => new Date(s.starts_at).getTime() < nowMs);

  const coachName = (id: string) =>
    coaches.find((c) => c.id === id)?.full_name || "—";
  const programName = (id: string | null) =>
    id ? programs.find((p) => p.id === id)?.name || "—" : null;

  function sessionRow(s: GroupSession) {
    const c = countOf(s.id);
    const isPast = new Date(s.starts_at).getTime() < nowMs;
    return (
      <li
        key={s.id}
        className={`rounded-xl border border-border  ${
          s.canceled_at ? "opacity-50" : ""
        }`}
      >
        <button
          type="button"
          onClick={() => loadRoster(s.id)}
          className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-left text-sm"
        >
          <span className="font-medium">
            {s.kind === "online" ? <Monitor className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> : <MapPin className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />} {s.title}
          </span>
          <span className="opacity-60">{fmt(s.starts_at)}</span>
          <span className="opacity-60">{s.duration_min}′</span>
          <span className="ml-auto flex items-center gap-2 text-xs">
            {s.canceled_at && (
              <span className="rounded-full bg-danger-wash border border-danger/30 px-2 py-0.5 text-danger-ink">
                Cancelada
              </span>
            )}
            {programName(s.program_id) && (
              <span className="rounded-full border border-border  px-2 py-0.5">
                {programName(s.program_id)}
              </span>
            )}
            <span
              className={
                c.booked >= s.capacity ? "font-medium text-warning" : ""
              }
            >
              {c.booked}/{s.capacity}
            </span>
            {c.waiting > 0 && <span><Hourglass className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> {c.waiting}</span>}
            <span className="opacity-60">{coachName(s.coach_id)}</span>
          </span>
        </button>
        {open === s.id && (
          <div className="space-y-2 border-t border-border px-3 py-2 text-sm">
            {roster.length === 0 && (
              <p className="text-xs opacity-60">Sin reservas todavía.</p>
            )}
            {roster.map((r) => (
              <div
                key={r.booking_id ?? `w${r.waitlist_id}`}
                className="flex flex-wrap items-center gap-2"
              >
                <span>
                  {r.status === "lista_espera" ? <Hourglass className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> : <User className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />} {r.client_name}
                  {r.promoted && (
                    <span className="ml-1 text-xs opacity-60">(promovido)</span>
                  )}
                  {r.has_pack && <span className="ml-1 text-xs"><Ticket className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /></span>}
                </span>
                {r.status === "lista_espera" ? (
                  <button
                    type="button"
                    onClick={() => removeFromWaitlist(s.id, r.client_id)}
                    className="ml-auto text-xs opacity-60 hover:opacity-100"
                  >
                    Quitar
                  </button>
                ) : (
                  <span className="ml-auto flex items-center gap-1 text-xs">
                    {isPast &&
                      (["asistio", "no_show"] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() =>
                            attendance(
                              s.id,
                              r.booking_id!,
                              r.status === st ? "reservada" : st
                            )
                          }
                          className={`rounded-full px-2 py-0.5 ${
                            r.status === st
                              ? st === "asistio"
                                ? "bg-success-wash border border-success/30 text-success-ink"
                                : "bg-danger-wash border border-danger/30 text-danger-ink"
                              : "border border-border  opacity-60 hover:opacity-100"
                          }`}
                        >
                          {st === "asistio" ? "Asistió" : "No acude"}
                        </button>
                      ))}
                    {!isPast && !s.canceled_at && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => cancelBooking(s.id, r.booking_id!)}
                        className="opacity-60 hover:opacity-100"
                      >
                        Cancelar plaza
                      </button>
                    )}
                  </span>
                )}
              </div>
            ))}
            {!s.canceled_at && !isPast && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <select
                  value={addClient}
                  onChange={(e) => setAddClient(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Añadir cliente…</option>
                  {clients.map((cl) => (
                    <option key={cl.id} value={cl.id}>
                      {cl.full_name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy || !addClient}
                  onClick={() => book(s.id)}
                  className="rounded-button border border-border px-2.5 py-1.5 text-xs"
                >
                  Reservar plaza
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => cancelSession(s.id)}
                  className="ml-auto text-xs text-danger opacity-70 hover:opacity-100"
                >
                  Cancelar sesión
                </button>
              </div>
            )}
          </div>
        )}
      </li>
    );
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-medium">Sesiones grupales</h2>
        <p className="text-sm opacity-60">
          Los clientes reservan desde su app; si el aforo se llena entran en
          lista de espera y se promociona al primero cuando se libera plaza.
          {settings &&
            ` Cancelación con ${settings.min_cancel_hours} h de antelación.`}
        </p>
      </div>

      <form onSubmit={create} className="flex flex-wrap items-end gap-2">
        <label className="space-y-1 text-sm">
          <span className="block text-xs opacity-60">Título</span>
          <input
            required
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            className={`${inputCls} w-44`}
            placeholder="Funcional grupo"
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block text-xs opacity-60">Tipo</span>
          <select
            value={form.kind}
            onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}
            className={inputCls}
          >
            <option value="presencial">Presencial</option>
            <option value="online">Online</option>
          </select>
        </label>
        {form.kind === "presencial" ? (
          <label className="space-y-1 text-sm">
            <span className="block text-xs opacity-60">Lugar</span>
            <input
              value={form.location}
              onChange={(e) =>
                setForm((f) => ({ ...f, location: e.target.value }))
              }
              className={`${inputCls} w-36`}
              placeholder="Sala 1"
            />
          </label>
        ) : (
          <label className="space-y-1 text-sm">
            <span className="block text-xs opacity-60">Enlace</span>
            <input
              type="url"
              value={form.meet_link}
              onChange={(e) =>
                setForm((f) => ({ ...f, meet_link: e.target.value }))
              }
              className={`${inputCls} w-44`}
              placeholder="https://meet…"
            />
          </label>
        )}
        <label className="space-y-1 text-sm">
          <span className="block text-xs opacity-60">Fecha y hora</span>
          <input
            type="datetime-local"
            required
            value={form.date}
            onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
            className={inputCls}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block text-xs opacity-60">Min</span>
          <input
            type="number"
            min={15}
            step={5}
            value={form.duration_min}
            onChange={(e) =>
              setForm((f) => ({ ...f, duration_min: e.target.value }))
            }
            className={`${inputCls} w-16`}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block text-xs opacity-60">Aforo</span>
          <input
            type="number"
            min={1}
            value={form.capacity}
            onChange={(e) =>
              setForm((f) => ({ ...f, capacity: e.target.value }))
            }
            className={`${inputCls} w-16`}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block text-xs opacity-60">Coach</span>
          <select
            required
            value={form.coach_id}
            onChange={(e) =>
              setForm((f) => ({ ...f, coach_id: e.target.value }))
            }
            className={inputCls}
          >
            <option value="">Coach…</option>
            {coaches.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name || "Sin nombre"}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="block text-xs opacity-60">Visible para</span>
          <select
            value={form.program_id}
            onChange={(e) =>
              setForm((f) => ({ ...f, program_id: e.target.value }))
            }
            className={inputCls}
          >
            <option value="">Todos los clientes</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                Programa: {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="block text-xs opacity-60">Semanas</span>
          <input
            type="number"
            min={1}
            max={26}
            value={form.weeks}
            onChange={(e) => setForm((f) => ({ ...f, weeks: e.target.value }))}
            className={`${inputCls} w-16`}
            title="1 = sesión suelta; N = repetir semanalmente N semanas"
          />
        </label>
        <button
          type="submit"
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          Crear
        </button>
      </form>
      {error && <p className="text-sm text-danger">{error}</p>}

      <ul className="space-y-2">{upcoming.map(sessionRow)}</ul>

      <button
        type="button"
        onClick={() => setShowPast((v) => !v)}
        className="text-xs opacity-60 hover:opacity-100"
      >
        {showPast ? "Ocultar pasadas" : "Ver sesiones pasadas (asistencia)"}
      </button>
      {showPast && (
        <ul className="space-y-2">{past.reverse().map(sessionRow)}</ul>
      )}
    </section>
  );
}
