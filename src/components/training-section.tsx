"use client";

import { createClient } from "@/lib/supabase/client";
import { localToday } from "@/lib/dates";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ClientProgram, ClientSession, Program } from "@/lib/types";
import { Dumbbell, X } from "lucide-react";
import { Panel } from "@/components/panel";

const inputCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none";

export function TrainingSection({
  clientId,
  programs,
  assignments,
  sessions,
}: {
  clientId: string;
  programs: Program[];
  assignments: ClientProgram[];
  sessions: ClientSession[];
}) {
  const router = useRouter();
  const [programId, setProgramId] = useState("");
  const [startDate, setStartDate] = useState(
    localToday()
  );
  const [error, setError] = useState<string | null>(null);
  const [openSession, setOpenSession] = useState<string | null>(null);
  const [log, setLog] = useState({ rpe: "7", pain: "0", feedback: "" });
  const [showFree, setShowFree] = useState(false);
  const [free, setFree] = useState({
    date: localToday(),
    title: "",
    content: "",
  });

  const supabase = createClient();

  async function addFreeSession() {
    setError(null);
    const { error } = await supabase.from("client_sessions").insert({
      client_id: clientId,
      date: free.date,
      title: free.title,
      blocks: free.content
        ? [{ name: "", content: free.content, exercise_ids: [] }]
        : [],
    });
    if (error) {
      setError(error.message);
      return;
    }
    setFree({ date: free.date, title: "", content: "" });
    setShowFree(false);
    router.refresh();
  }

  async function assign() {
    if (!programId) return;
    setError(null);
    const { error } = await supabase.rpc("assign_program", {
      p_client: clientId,
      p_program: programId,
      p_start: startDate,
    });
    if (error) {
      setError(error.message);
      return;
    }
    setProgramId("");
    router.refresh();
  }

  async function deactivate(assignmentId: string) {
    setError(null);
    const { error } = await supabase.rpc("deactivate_assignment", {
      p_assignment: assignmentId,
    });
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
  }

  async function complete(sessionId: string) {
    setError(null);
    const { error } = await supabase
      .from("client_sessions")
      .update({
        status: "completada",
        rpe: Number(log.rpe) || null,
        pain: Number(log.pain),
        feedback: log.feedback,
        completed_at: new Date().toISOString(),
      })
      .eq("id", sessionId);
    if (error) {
      setError(error.message);
      return;
    }
    setOpenSession(null);
    setLog({ rpe: "7", pain: "0", feedback: "" });
    router.refresh();
  }

  async function setStatus(sessionId: string, status: "pendiente" | "saltada") {
    setError(null);
    const { error } = await supabase
      .from("client_sessions")
      .update({ status, rpe: null, pain: null, completed_at: null })
      .eq("id", sessionId);
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
  }

  const today = localToday();
  const due = sessions.filter((s) => s.date <= today);
  const compliance = due.length
    ? Math.round(
        (due.filter((s) => s.status === "completada").length / due.length) * 100
      )
    : null;

  const programName = (id: string) =>
    programs.find((p) => p.id === id)?.name ?? "Programa";

  return (
    <Panel
      icon={Dumbbell}
      title="Entrenamiento"
      bodyClassName="space-y-4"
      actions={
        compliance !== null && (
          <span
            className={`rounded-full px-2 py-0.5 text-xs ${
              compliance >= 70
                ? "bg-success-wash border border-success/30 text-success-ink"
                : "bg-warning-wash border border-warning/30 text-warning-ink"
            }`}
          >
            Cumplimiento {compliance} %
          </span>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={programId}
          onChange={(e) => setProgramId(e.target.value)}
          className={inputCls}
        >
          <option value="">Asignar programa…</option>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className={inputCls}
        />
        <button
          onClick={assign}
          disabled={!programId}
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-40"
        >
          Asignar
        </button>
        <button
          onClick={() => setShowFree((v) => !v)}
          className="rounded-button border border-border px-3 py-1.5 text-sm"
        >
          + Sesión suelta
        </button>
      </div>

      {showFree && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2">
          <input
            type="date"
            value={free.date}
            onChange={(e) => setFree((f) => ({ ...f, date: e.target.value }))}
            className={inputCls}
          />
          <input
            placeholder="Título (ej. Sesión de movilidad)"
            value={free.title}
            onChange={(e) => setFree((f) => ({ ...f, title: e.target.value }))}
            className={`${inputCls} flex-1 min-w-40`}
          />
          <input
            placeholder="Contenido / video (opcional)"
            value={free.content}
            onChange={(e) =>
              setFree((f) => ({ ...f, content: e.target.value }))
            }
            className={`${inputCls} flex-1 min-w-40`}
          />
          <button
            onClick={addFreeSession}
            disabled={!free.title}
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-40"
          >
            Crear
          </button>
        </div>
      )}

      {assignments.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          {assignments.map((a) => (
            <span
              key={a.id}
              className="flex items-center gap-2 rounded-full border border-border  px-2.5 py-1"
            >
              {programName(a.program_id)} · desde{" "}
              {new Date(a.start_date).toLocaleDateString("es-ES")}
              <button
                onClick={() => deactivate(a.id)}
                title="Desactivar (borra sesiones futuras pendientes)"
                className="opacity-40 hover:opacity-100"
              >
                <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}

      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="grid gap-1.5">
        {sessions.map((s) => (
          <div
            key={s.id}
            className="rounded-lg border border-border px-3 py-2 text-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex-1">
                <span
                  className={
                    s.status === "completada"
                      ? "line-through opacity-60"
                      : s.status === "saltada"
                        ? "opacity-40"
                        : ""
                  }
                >
                  <span className="font-medium">
                    {new Date(s.date).toLocaleDateString("es-ES", {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    })}
                  </span>{" "}
                  — {s.title}
                </span>
                {s.status === "completada" && s.rpe !== null && (
                  <span className="ml-2 text-xs opacity-60">
                    RPE {s.rpe} · dolor {s.pain}
                  </span>
                )}
              </span>
              {s.status === "pendiente" ? (
                <>
                  <button
                    onClick={() =>
                      setOpenSession(openSession === s.id ? null : s.id)
                    }
                    className="rounded-button bg-action px-2.5 py-1 text-xs font-medium text-action-ink"
                  >
                    Completar
                  </button>
                  <button
                    onClick={() => setStatus(s.id, "saltada")}
                    className="text-xs opacity-40 hover:opacity-100"
                  >
                    Saltada
                  </button>
                </>
              ) : (
                <button
                  onClick={() => setStatus(s.id, "pendiente")}
                  className="text-xs opacity-40 hover:opacity-100"
                >
                  Reabrir
                </button>
              )}
            </div>

            {openSession === s.id && (
              <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border  pt-2">
                <label className="text-xs opacity-60">RPE</label>
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={log.rpe}
                  onChange={(e) => setLog((l) => ({ ...l, rpe: e.target.value }))}
                  className={`${inputCls} w-16`}
                />
                <label className="text-xs opacity-60">Dolor</label>
                <input
                  type="number"
                  min="0"
                  max="10"
                  value={log.pain}
                  onChange={(e) =>
                    setLog((l) => ({ ...l, pain: e.target.value }))
                  }
                  className={`${inputCls} w-16`}
                />
                <input
                  placeholder="Feedback (opcional)"
                  value={log.feedback}
                  onChange={(e) =>
                    setLog((l) => ({ ...l, feedback: e.target.value }))
                  }
                  className={`${inputCls} flex-1 min-w-40`}
                />
                <button
                  onClick={() => complete(s.id)}
                  className="rounded-button bg-action px-3 py-1.5 text-xs font-medium text-action-ink"
                >
                  Registrar
                </button>
              </div>
            )}
          </div>
        ))}
        {!sessions.length && (
          <p className="text-sm opacity-60">
            Sin sesiones todavía — asigna un programa.
          </p>
        )}
      </div>
    </Panel>
  );
}
