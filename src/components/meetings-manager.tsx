"use client";

import { createClient } from "@/lib/supabase/client";
import { mutate } from "@/lib/supabase/must";
import { localDateTime } from "@/lib/dates";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Meeting, MeetingCase, Profile } from "@/lib/types";
import { FileText, Sparkles } from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none";

const CASE_STATUS = ["abierto", "decidido", "aplicado"];

// MTG-01/02/03: reuniones con orden del día, preparación (solo managers),
// casos clínicos, acta con IA y tareas de la reunión
export function MeetingsManager({
  meetings,
  cases,
  team,
  clients,
  isManager,
  myId,
}: {
  meetings: Meeting[];
  cases: MeetingCase[];
  team: Profile[];
  clients: { id: string; full_name: string }[];
  isManager: boolean;
  myId: string;
}) {
  const router = useRouter();
  const [showNew, setShowNew] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState({
    kind: "semanal",
    date: localDateTime(new Date()),
    agenda: "",
  });
  const [draft, setDraft] = useState<Partial<Meeting>>({});
  const [caseForm, setCaseForm] = useState({
    client_id: "",
    situation: "",
    proposal: "",
  });
  const [transcript, setTranscript] = useState("");
  const [taskForm, setTaskForm] = useState({ title: "", assignee: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const supabase = createClient();

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from("meetings").insert({
      kind: form.kind,
      date: new Date(form.date).toISOString(),
      agenda: form.agenda,
    });
    if (error) {
      setError("No se pudo crear.");
      return;
    }
    setShowNew(false);
    router.refresh();
  }

  // Escribe y refresca; si falla, lo dice y deja el formulario como estaba.
  async function run(query: Parameters<typeof mutate>[0]) {
    setError(null);
    const { error } = await mutate(query);
    if (error) {
      setError(error);
      return false;
    }
    router.refresh();
    return true;
  }

  async function save(id: string, patch: Partial<Meeting>) {
    await run(supabase.from("meetings").update(patch).eq("id", id));
  }

  async function addCase(meetingId: string) {
    if (!caseForm.situation.trim()) return;
    const ok = await run(
      supabase.from("meeting_cases").insert({
        meeting_id: meetingId,
        client_id: caseForm.client_id || null,
        situation: caseForm.situation,
        proposal: caseForm.proposal,
      })
    );
    if (ok) setCaseForm({ client_id: "", situation: "", proposal: "" });
  }

  async function cycleCase(c: MeetingCase) {
    const next =
      CASE_STATUS[(CASE_STATUS.indexOf(c.status) + 1) % CASE_STATUS.length];
    await run(supabase.from("meeting_cases").update({ status: next }).eq("id", c.id));
  }

  async function generateMinutes(id: string) {
    setError(null);
    setBusy(true);
    const res = await fetch("/api/ia", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "reunion", id, text: transcript }),
    });
    setBusy(false);
    if (!res.ok) {
      setError("La IA no pudo generar el acta.");
      return;
    }
    const { output } = await res.json();
    setDraft((d) => ({ ...d, minutes: output }));
    setTranscript("");
    router.refresh();
  }

  async function addTask(meetingId: string) {
    if (!taskForm.title.trim() || !taskForm.assignee) return;
    const ok = await run(
      supabase.from("tasks").insert({
        title: taskForm.title,
        assignee_id: taskForm.assignee,
        meeting_id: meetingId,
        created_by: myId,
      })
    );
    if (ok) setTaskForm({ title: "", assignee: "" });
  }

  const clientName = (id: string | null) =>
    clients.find((p) => p.id === id)?.full_name ?? "Sin cliente";

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm opacity-60">
          Orden del día, casos clínicos y acta con IA.
        </p>
        <button
          onClick={() => setShowNew((v) => !v)}
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          + Reunión
        </button>
      </div>

      {showNew && (
        <form
          onSubmit={create}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-3"
        >
          <select
            value={form.kind}
            onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}
            className={inputCls}
          >
            {["semanal", "clínica", "dirección", "comercial"].map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <input
            type="datetime-local"
            value={form.date}
            onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
            className={inputCls}
          />
          <input
            placeholder="Orden del día"
            value={form.agenda}
            onChange={(e) => setForm((f) => ({ ...f, agenda: e.target.value }))}
            className={`${inputCls} flex-1 min-w-44`}
          />
          <button
            type="submit"
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
          >
            Crear
          </button>
        </form>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="grid gap-2">
        {meetings.map((mtg) => {
          const mtgCases = cases.filter((c) => c.meeting_id === mtg.id);
          return (
            <div
              key={mtg.id}
              className="rounded-xl border border-border p-3 text-sm"
            >
              <button
                onClick={() => {
                  setOpen(open === mtg.id ? null : mtg.id);
                  setDraft(mtg);
                  setError(null);
                }}
                className="flex w-full items-center gap-2 text-left"
              >
                <span className="rounded-full bg-surface px-2 py-0.5 text-xs capitalize">
                  {mtg.kind}
                </span>
                <span className="flex-1 font-medium">
                  {new Date(mtg.date).toLocaleString("es-ES", {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
                {mtgCases.length > 0 && (
                  <span className="text-xs opacity-50">
                    {mtgCases.length} casos
                  </span>
                )}
                {mtg.minutes && <span className="text-xs"><FileText className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /></span>}
                <span>{open === mtg.id ? "▾" : "▸"}</span>
              </button>

              {open === mtg.id && (
                <div className="mt-3 space-y-3 border-t border-border  pt-3">
                  <textarea
                    placeholder="Orden del día"
                    rows={2}
                    value={draft.agenda ?? ""}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, agenda: e.target.value }))
                    }
                    onBlur={() => save(mtg.id, { agenda: draft.agenda })}
                    className={`${inputCls} w-full`}
                  />
                  {isManager && (
                    <textarea
                      placeholder="Preparación (solo la ven los managers)"
                      rows={2}
                      value={draft.prep ?? ""}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, prep: e.target.value }))
                      }
                      onBlur={() => save(mtg.id, { prep: draft.prep })}
                      className={`${inputCls} w-full`}
                    />
                  )}

                  <div className="space-y-2">
                    <p className="text-xs font-medium opacity-60">
                      Casos clínicos
                    </p>
                    {mtgCases.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-lg border border-border px-3 py-2"
                      >
                        <div className="flex items-center gap-2">
                          <span className="flex-1 font-medium">
                            {clientName(c.client_id)}
                          </span>
                          <button
                            onClick={() => cycleCase(c)}
                            className={`rounded-full px-2 py-0.5 text-xs ${
                              c.status === "aplicado"
                                ? "bg-success-wash border border-success/30 text-success-ink"
                                : c.status === "decidido"
                                  ? "bg-accent-wash border border-accent/30 text-accent-ink"
                                  : "bg-warning-wash border border-warning/30 text-warning-ink"
                            }`}
                          >
                            {c.status}
                          </button>
                        </div>
                        <p className="opacity-70">{c.situation}</p>
                        {c.proposal && (
                          <p className="text-xs opacity-60">→ {c.proposal}</p>
                        )}
                      </div>
                    ))}
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={caseForm.client_id}
                        onChange={(e) =>
                          setCaseForm((f) => ({ ...f, client_id: e.target.value }))
                        }
                        className={inputCls}
                      >
                        <option value="">Sin cliente</option>
                        {clients.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.full_name}
                          </option>
                        ))}
                      </select>
                      <input
                        placeholder="Situación"
                        value={caseForm.situation}
                        onChange={(e) =>
                          setCaseForm((f) => ({ ...f, situation: e.target.value }))
                        }
                        className={`${inputCls} flex-1 min-w-36`}
                      />
                      <input
                        placeholder="Propuesta"
                        value={caseForm.proposal}
                        onChange={(e) =>
                          setCaseForm((f) => ({ ...f, proposal: e.target.value }))
                        }
                        className={`${inputCls} flex-1 min-w-36`}
                      />
                      <button
                        onClick={() => addCase(mtg.id)}
                        className="rounded-button border border-border px-2.5 py-1 text-xs"
                      >
                        + Caso
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-medium opacity-60">
                      Acta {mtg.minutes && "· generada"}
                    </p>
                    {(draft.minutes ?? mtg.minutes) && (
                      <p className="whitespace-pre-wrap rounded-lg bg-surface p-3 text-xs">
                        {draft.minutes ?? mtg.minutes}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <textarea
                        placeholder="Pega la transcripción o tus notas y la IA redacta el acta…"
                        rows={2}
                        value={transcript}
                        onChange={(e) => setTranscript(e.target.value)}
                        className={`${inputCls} w-full`}
                      />
                      <button
                        onClick={() => generateMinutes(mtg.id)}
                        disabled={busy || !transcript.trim()}
                        className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-40"
                      >
                        {busy ? "Generando…" : <><Sparkles className="inline h-4 w-4 align-[-3px]" aria-hidden="true" /> Generar acta</>}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      placeholder="Tarea derivada de la reunión"
                      value={taskForm.title}
                      onChange={(e) =>
                        setTaskForm((f) => ({ ...f, title: e.target.value }))
                      }
                      className={`${inputCls} flex-1 min-w-40`}
                    />
                    <select
                      value={taskForm.assignee}
                      onChange={(e) =>
                        setTaskForm((f) => ({ ...f, assignee: e.target.value }))
                      }
                      className={inputCls}
                    >
                      <option value="">Asignar a…</option>
                      {team.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.full_name || "Sin nombre"}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={() => addTask(mtg.id)}
                      className="rounded-button border border-border px-2.5 py-1 text-xs"
                    >
                      + Tarea
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {!meetings.length && (
          <p className="text-sm opacity-60">Sin reuniones registradas.</p>
        )}
      </div>
    </section>
  );
}
