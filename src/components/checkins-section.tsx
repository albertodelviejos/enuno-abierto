"use client";

import { createClient } from "@/lib/supabase/client";
import { mutate } from "@/lib/supabase/must";
import { localToday } from "@/lib/dates";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type {
  AppForm,
  CheckinGoalValue,
  ClientCheckin,
  ClientGoal,
  FormRequest,
  FormSubmission,
  PlanCheckpoint,
} from "@/lib/types";
import { checkpointTitle, waLink } from "@/lib/crm";
import { answerText } from "@/lib/client-summary";
import { CalendarCheck } from "lucide-react";
import { Panel } from "@/components/panel";

const num = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

export function CheckinsSection({
  clientId,
  hasPlan,
  checkpoints,
  checkins,
  goals,
  goalValues,
  forms = [],
  requests = [],
  submissions = [],
  clientName,
  clientPhone,
  canEdit,
  appOrigin,
}: {
  clientId: string;
  hasPlan: boolean;
  checkpoints: PlanCheckpoint[];
  checkins: ClientCheckin[];
  goals: ClientGoal[];
  goalValues: CheckinGoalValue[];
  forms?: AppForm[];
  requests?: FormRequest[];
  submissions?: FormSubmission[];
  clientName?: string;
  clientPhone?: string;
  canEdit: boolean;
  // origen del negocio (accountOrigin): los enlaces que se mandan al cliente salen
  // con su host, no con el de la pestaña desde la que se copian
  appOrigin: string;
}) {
  const router = useRouter();
  const empty = {
    date: localToday(),
    result: "",
    summary: "",
    renewed: "",
    coach_rating: "",
    block_results: "",
    rating: "",
    new_objective: "",
  };
  const fillByCheckpoint = Object.fromEntries(
    checkins.map((c) => [c.checkpoint_id, c])
  );
  const nextEmpty = checkpoints.find((cp) => !fillByCheckpoint[cp.id]);
  const nextEmptyId = nextEmpty?.id;
  const valuesByCheckin: Record<string, CheckinGoalValue[]> = {};
  for (const v of goalValues) {
    (valuesByCheckin[v.checkin_id] ??= []).push(v);
  }
  const goalById = Object.fromEntries(goals.map((g) => [g.id, g]));
  const formById = Object.fromEntries(forms.map((f) => [f.id, f]));
  const formNames = Object.fromEntries(forms.map((f) => [f.id, f.name]));
  const requestByCheckpoint = Object.fromEntries(
    requests.filter((r) => r.checkpoint_id).map((r) => [r.checkpoint_id!, r])
  );
  const submissionByRequest = Object.fromEntries(
    submissions.filter((s) => s.request_id).map((s) => [s.request_id!, s])
  );

  function submissionFor(cp: PlanCheckpoint) {
    const req = requestByCheckpoint[cp.id];
    return req ? submissionByRequest[req.id] : undefined;
  }

  // Precarga del relleno de un punto: si es un punto formulario respondido,
  // las respuestas vinculadas rellenan nota y mediciones (el coach revisa).
  function prefillFor(cp: PlanCheckpoint) {
    let rating = "";
    let coachRating = "";
    const drafts: Record<string, string> = {};
    const sub = submissionFor(cp);
    const form = cp.form_id ? formById[cp.form_id] : undefined;
    if (sub && form) {
      for (const field of form.fields) {
        // jsonb: puede no ser string (número, null…)
        const v = answerText(sub.answers[field.key]);
        if (!v || !field.map) continue;
        if (field.map.target === "rating") rating = v;
        if (field.map.target === "rating_coach") coachRating = v;
        if (field.map.target === "goal") {
          const goalName = field.map.goal_name.trim().toLowerCase();
          const g = goals.find((x) => x.name.trim().toLowerCase() === goalName);
          if (g) drafts[g.id] = v;
        }
      }
    }
    return {
      fields: { ...empty, rating, coach_rating: coachRating },
      drafts,
    };
  }

  // El siguiente pendiente viene abierto: es lo que el coach hace el 90% de
  // las veces al entrar en la ficha.
  const autoOpen = canEdit && nextEmpty ? nextEmpty : null;
  const [activeId, setActiveId] = useState<string | null>(autoOpen?.id ?? null);
  const [fields, setFields] = useState(() =>
    autoOpen ? prefillFor(autoOpen).fields : empty
  );
  const [goalDrafts, setGoalDrafts] = useState<Record<string, string>>(() =>
    autoOpen ? prefillFor(autoOpen).drafts : {}
  );
  const [error, setError] = useState<string | null>(null);
  // errores de lo que se hace fuera del formulario abierto (pedir, anular, vaciar)
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  function open(cp: PlanCheckpoint) {
    setError(null);
    const p = prefillFor(cp);
    setFields(p.fields);
    setGoalDrafts(p.drafts);
    setActiveId(cp.id);
  }

  async function requestCheckpointForm(cp: PlanCheckpoint) {
    if (!cp.form_id) return;
    setActionError(null);
    const { data, error } = await mutate(
      createClient()
        .from("form_requests")
        .insert({ form_id: cp.form_id, client_id: clientId, checkpoint_id: cp.id })
        .select("id")
        .single(),
      "No se pudo crear la petición del formulario. Inténtalo de nuevo."
    );
    if (error !== null) return setActionError(error);
    const url = `${appOrigin}/f/${data.id}`;
    if (clientPhone) {
      const text = `Hola ${clientName?.split(" ")[0] ?? ""} te toca rellenar «${formNames[cp.form_id] ?? "el formulario"}» (1 min). Ábrelo aquí: ${url}`;
      window.open(waLink(clientPhone, text), "_blank");
    } else {
      await navigator.clipboard.writeText(url);
      setCopiedId(data.id);
    }
    router.refresh();
  }

  async function copyRequestLink(id: string) {
    await navigator.clipboard.writeText(`${appOrigin}/f/${id}`);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  async function cancelRequest(r: FormRequest) {
    if (!window.confirm("¿Anular la petición? El link dejará de funcionar."))
      return;
    setActionError(null);
    const { error } = await mutate(
      createClient().from("form_requests").delete().eq("id", r.id),
      "No se pudo anular la petición. Inténtalo de nuevo."
    );
    if (error) return setActionError(error);
    router.refresh();
  }

  async function fill(cp: PlanCheckpoint, e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setActionError(null);
    const supabase = createClient();
    const isMilestone = cp.kind === "final" || cp.kind === "control_bloque";
    const { data, error } = await supabase
      .from("client_checkins")
      .insert({
        client_id: clientId,
        checkpoint_id: cp.id,
        date: fields.date,
        result: fields.result,
        summary: cp.kind === "llamada" ? fields.summary : "",
        renewed: cp.kind === "renovacion" ? fields.renewed === "si" : null,
        block_results: isMilestone ? fields.block_results : "",
        rating:
          (isMilestone || cp.kind === "formulario") && fields.rating
            ? Number(fields.rating)
            : null,
        coach_rating:
          (isMilestone || cp.kind === "formulario") && fields.coach_rating
            ? Number(fields.coach_rating)
            : null,
        new_objective: isMilestone ? fields.new_objective : "",
      })
      .select("id")
      .single();
    if (error) {
      setError(error.message);
      return;
    }
    // valores de los objetivos medibles en este control: histórico + progreso
    const measured = goals.filter((g) => goalDrafts[g.id]?.trim());
    if (data && measured.length) {
      // El control ya está guardado: si fallan los valores no se deja el formulario
      // abierto (volver a guardar duplicaría el control), se avisa arriba.
      const valuesFailed =
        "El control se ha guardado, pero no los valores de los objetivos. Revísalos.";
      const values = await mutate(
        supabase.from("checkin_goal_values").insert(
          measured.map((g) => ({
            client_id: clientId,
            checkin_id: data.id,
            goal_id: g.id,
            value: Number(goalDrafts[g.id]),
          }))
        ),
        valuesFailed
      );
      const updates = await Promise.all(
        measured.map((g) =>
          mutate(
            supabase
              .from("client_goals")
              .update({ current_value: Number(goalDrafts[g.id]) })
              .eq("id", g.id),
            valuesFailed
          )
        )
      );
      if (values.error || updates.some((u) => u.error)) setActionError(valuesFailed);
    }
    // encadena al siguiente pendiente: control tras control sin buscar
    const next = checkpoints.find(
      (x) => x.id !== cp.id && !fillByCheckpoint[x.id]
    );
    if (next) open(next);
    else setActiveId(null);
    router.refresh();
  }

  async function clear(id: string) {
    if (!window.confirm("¿Vaciar este control? Se borra lo rellenado.")) return;
    setActionError(null);
    const { error } = await mutate(
      createClient().from("client_checkins").delete().eq("id", id),
      "No se pudo vaciar el control. Inténtalo de nuevo."
    );
    if (error) return setActionError(error);
    router.refresh();
  }

  return (
    <Panel
      id="seguimiento"
      icon={CalendarCheck}
      title="Seguimiento"
      className="scroll-mt-4"
      bodyClassName="space-y-3"
      actions={
        checkpoints.length > 0 && (
          <span className="rounded-full bg-surface px-2 py-0.5 text-xs">
            {checkins.length}/{checkpoints.length} completados
          </span>
        )
      }
    >
      {checkpoints.length > 0 && (
        <div className="h-1.5 overflow-hidden rounded-full bg-surface">
          <div
            className="h-full rounded-full bg-accent transition-all"
            style={{
              width: `${Math.round((checkins.length / checkpoints.length) * 100)}%`,
            }}
          />
        </div>
      )}

      {actionError && <p className="text-sm text-danger">{actionError}</p>}

      {!hasPlan && (
        <p className="text-sm opacity-60">
          Asigna un programa de catálogo al cliente para ver su seguimiento.
        </p>
      )}
      {hasPlan && checkpoints.length === 0 && (
        <p className="text-sm opacity-60">
          Este programa aún no tiene estructura de seguimiento. El admin la
          define en Programas → «Seguimiento».
        </p>
      )}

      {(() => {
        const renderRow = (cp: PlanCheckpoint, timeline = true) => {
          const done = fillByCheckpoint[cp.id];
          const isMilestone = cp.kind === "final" || cp.kind === "control_bloque";
          const cpRequest =
            cp.kind === "formulario" ? requestByCheckpoint[cp.id] : undefined;
          const cpSubmission =
            cp.kind === "formulario" ? submissionFor(cp) : undefined;
          const cpForm = cp.form_id ? formById[cp.form_id] : undefined;
          const isNext = cp.id === nextEmptyId;
          const dot = done
            ? "bg-success"
            : isNext
              ? "bg-accent ring-2 ring-accent-soft"
              : "bg-sunken";
          return (
            <div key={cp.id} className={timeline ? "relative pl-6" : ""}>
              {timeline && (
                <span
                  aria-hidden
                  className={`absolute left-0 top-3.5 h-3.5 w-3.5 rounded-full border-2 border-background ${dot}`}
                />
              )}
              <div
                className={`rounded-lg border px-3 py-2 ${
                  done
                    ? "border-border"
                    : isNext
                      ? "border-accent/50"
                      : "border-dashed border-border"
                }`}
              >
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className={done ? "font-medium" : "font-medium opacity-60"}>
                  {checkpointTitle(cp, checkpoints, formNames)}
                </span>
                {cp.kind === "formulario" && (
                  <>
                    {cpSubmission ? (
                      <span className="rounded-full bg-success-wash border border-success/30 px-2 py-0.5 text-xs text-success-ink">
                        Respondido ✓
                      </span>
                    ) : cpRequest ? (
                      <>
                        <span className="rounded-full bg-warning-wash border border-warning/30 px-2 py-0.5 text-xs text-warning-ink">
                          Formulario pendiente
                        </span>
                        {canEdit && (
                          <>
                            <button
                              onClick={() => copyRequestLink(cpRequest.id)}
                              className="text-xs opacity-60 hover:opacity-100"
                            >
                              {copiedId === cpRequest.id ? "Copiado ✓" : "Copiar link"}
                            </button>
                            <button
                              onClick={() => cancelRequest(cpRequest)}
                              className="text-xs opacity-60 hover:opacity-100"
                            >
                              Anular
                            </button>
                          </>
                        )}
                      </>
                    ) : (
                      canEdit &&
                      !done && (
                        <button
                          onClick={() => requestCheckpointForm(cp)}
                          className="rounded-button bg-success-wash border border-success/30 px-2.5 py-0.5 text-xs font-medium text-success-ink"
                        >
                          {clientPhone ? "Pedir por WhatsApp" : "Generar link"}
                        </button>
                      )
                    )}
                  </>
                )}
                {done ? (
                  <>
                    <span className="text-xs opacity-60">
                      {new Date(done.date).toLocaleDateString("es-ES", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                    <span className="flex-1 min-w-40">
                      {done.result}
                      {done.summary && (
                        <span className="block text-xs opacity-60">
                          Resumen: {done.summary}
                        </span>
                      )}
                      {(valuesByCheckin[done.id] ?? []).length > 0 && (
                        <span className="block text-xs opacity-60">
                          {(valuesByCheckin[done.id] ?? [])
                            .map((v) => {
                              const g = goalById[v.goal_id];
                              return g
                                ? `${g.name}: ${num.format(v.value)}${g.unit ? ` ${g.unit}` : ""}`
                                : null;
                            })
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      )}
                    </span>
                    {done.block_results && (
                      <span className="rounded-full bg-surface px-2 py-0.5 text-xs">
                        Bloque: {done.block_results}
                      </span>
                    )}
                    {done.renewed != null && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs ${
                          done.renewed
                            ? "bg-success-wash border border-success/30 text-success-ink"
                            : "bg-danger-wash border border-danger/30 text-danger-ink"
                        }`}
                      >
                        {done.renewed ? "Renueva ✓" : "No renueva"}
                      </span>
                    )}
                    {done.rating != null && (
                      <span className="rounded-full bg-success-wash border border-success/30 px-2 py-0.5 text-xs text-success-ink">
                        Programa {done.rating}
                      </span>
                    )}
                    {done.coach_rating != null && (
                      <span className="rounded-full bg-success-wash border border-success/30 px-2 py-0.5 text-xs text-success-ink">
                        Coach {done.coach_rating}
                      </span>
                    )}
                    {done.new_objective && (
                      <span className="text-xs opacity-60">
                        Nuevo objetivo: {done.new_objective}
                      </span>
                    )}
                    {canEdit && (
                      <button
                        onClick={() => clear(done.id)}
                        className="text-xs opacity-60 hover:opacity-100"
                      >
                        Vaciar
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <span className="flex-1 text-xs opacity-40">Pendiente</span>
                    {canEdit && activeId !== cp.id && (
                      <button
                        onClick={() => open(cp)}
                        className={`text-xs ${
                          nextEmptyId === cp.id
                            ? "font-medium text-accent-strong"
                            : "opacity-60 hover:opacity-100"
                        }`}
                      >
                        {cpSubmission ? "Revisar y completar" : "Rellenar"}
                      </button>
                    )}
                  </>
                )}
              </div>

              {cpSubmission && cpForm && (
                <details className="mt-1">
                  <summary className="cursor-pointer select-none text-xs opacity-60 hover:opacity-100">
                    Ver respuestas del cliente (
                    {new Date(cpSubmission.created_at).toLocaleDateString("es-ES")})
                  </summary>
                  <dl className="mt-2 space-y-1.5 border-t border-border  pt-2 text-sm">
                    {Object.entries(cpSubmission.answers).map(([k, v]) => (
                      <div key={k}>
                        <dt className="font-medium">
                          {cpForm.fields.find((f) => f.key === k)?.label ?? k}
                        </dt>
                        <dd className="opacity-70">{answerText(v) || "—"}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              )}

              {canEdit && !done && activeId === cp.id && (
                <form onSubmit={(e) => fill(cp, e)} className="mt-2 space-y-2">
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="space-y-1">
                      <span className="text-xs opacity-60">Fecha</span>
                      <input
                        type="date"
                        required
                        value={fields.date}
                        onChange={(e) =>
                          setFields((f) => ({ ...f, date: e.target.value }))
                        }
                        className={`${inputCls} w-full`}
                      />
                    </label>
                    <label className="flex-1 min-w-48 space-y-1">
                      <span className="text-xs opacity-60">
                        {cp.kind === "formulario"
                          ? "Observaciones (opcional)"
                          : "Resultado"}
                      </span>
                      <input
                        required={cp.kind !== "formulario"}
                        placeholder={
                          cp.kind === "formulario"
                            ? "Tu lectura de las respuestas"
                            : "p. ej. Pierde 0,5 kgs y 1 cm"
                        }
                        value={fields.result}
                        onChange={(e) =>
                          setFields((f) => ({ ...f, result: e.target.value }))
                        }
                        className={`${inputCls} w-full`}
                      />
                    </label>
                    {cp.kind === "formulario" && (
                      <>
                        <label className="w-28 space-y-1">
                          <span className="text-xs opacity-60">Nota programa</span>
                          <input
                            type="number"
                            min="1"
                            max="10"
                            value={fields.rating}
                            onChange={(e) =>
                              setFields((f) => ({ ...f, rating: e.target.value }))
                            }
                            className={`${inputCls} w-full`}
                          />
                        </label>
                        <label className="w-28 space-y-1">
                          <span className="text-xs opacity-60">Nota coach</span>
                          <input
                            type="number"
                            min="1"
                            max="10"
                            value={fields.coach_rating}
                            onChange={(e) =>
                              setFields((f) => ({ ...f, coach_rating: e.target.value }))
                            }
                            className={`${inputCls} w-full`}
                          />
                        </label>
                      </>
                    )}
                  </div>
                  {goals.length > 0 && (
                    <div className="flex flex-wrap items-end gap-2">
                      {goals.map((g) => (
                        <label key={g.id} className="w-28 space-y-1">
                          <span className="text-xs opacity-60">
                            {g.name}
                            {g.unit && ` (${g.unit})`}
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            placeholder={
                              g.current_value != null
                                ? num.format(g.current_value)
                                : num.format(g.start_value)
                            }
                            value={goalDrafts[g.id] ?? ""}
                            onChange={(e) =>
                              setGoalDrafts((d) => ({ ...d, [g.id]: e.target.value }))
                            }
                            className={`${inputCls} w-full`}
                          />
                        </label>
                      ))}
                    </div>
                  )}
                  {cp.kind === "renovacion" && (
                    <label className="block w-40 space-y-1">
                      <span className="text-xs opacity-60">¿Renueva?</span>
                      <select
                        required
                        value={fields.renewed}
                        onChange={(e) =>
                          setFields((f) => ({ ...f, renewed: e.target.value }))
                        }
                        className={`${inputCls} w-full bg-background`}
                      >
                        <option value="">Elegir…</option>
                        <option value="si">Sí, renueva</option>
                        <option value="no">No renueva</option>
                      </select>
                    </label>
                  )}
                  {cp.kind === "llamada" && (
                    <label className="block space-y-1">
                      <span className="text-xs opacity-60">Resumen de la llamada</span>
                      <textarea
                        rows={2}
                        placeholder="Qué se habló, acuerdos, ajustes…"
                        value={fields.summary}
                        onChange={(e) =>
                          setFields((f) => ({ ...f, summary: e.target.value }))
                        }
                        className={`${inputCls} w-full`}
                      />
                    </label>
                  )}
                  {isMilestone && (
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="flex-1 min-w-48 space-y-1">
                        <span className="text-xs opacity-60">Resultados del bloque</span>
                        <input
                          placeholder="p. ej. -2 kgs y 3 cm en 4 semanas"
                          value={fields.block_results}
                          onChange={(e) =>
                            setFields((f) => ({ ...f, block_results: e.target.value }))
                          }
                          className={`${inputCls} w-full`}
                        />
                      </label>
                      <label className="w-24 space-y-1">
                        <span className="text-xs opacity-60">Nota (1-10)</span>
                        <input
                          type="number"
                          min="1"
                          max="10"
                          value={fields.rating}
                          onChange={(e) =>
                            setFields((f) => ({ ...f, rating: e.target.value }))
                          }
                          className={`${inputCls} w-full`}
                        />
                      </label>
                      <label className="flex-1 min-w-40 space-y-1">
                        <span className="text-xs opacity-60">Nuevo objetivo</span>
                        <input
                          value={fields.new_objective}
                          onChange={(e) =>
                            setFields((f) => ({ ...f, new_objective: e.target.value }))
                          }
                          className={`${inputCls} w-full`}
                        />
                      </label>
                    </div>
                  )}
                  {error && <p className="text-sm text-danger">{error}</p>}
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="rounded-button bg-action px-4 py-1.5 text-sm font-medium text-action-ink"
                    >
                      Guardar control
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveId(null)}
                      className="text-xs opacity-60 hover:opacity-100"
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              )}
              </div>
            </div>
          );
        };

        const doneRows = checkpoints.filter((cp) => fillByCheckpoint[cp.id]);
        const pendingRows = checkpoints.filter((cp) => !fillByCheckpoint[cp.id]);
        const lastDone = doneRows[doneRows.length - 1];
        const earlierDone = doneRows.slice(0, -1);

        return (
          <div className="relative text-sm">
            {checkpoints.length > 1 && (
              <div
                aria-hidden
                className="absolute bottom-4 left-[6px] top-4 w-px bg-surface"
              />
            )}
            <div className="grid gap-1.5">
              {earlierDone.length > 0 && (
                <details className="relative pl-6">
                  <span
                    aria-hidden
                    className="absolute left-0 top-1 h-3.5 w-3.5 rounded-full border-2 border-background bg-success"
                  />
                  <summary className="cursor-pointer select-none text-xs opacity-60 hover:opacity-100">
                    {earlierDone.length} completado{earlierDone.length === 1 ? "" : "s"} anteriores
                  </summary>
                  <div className="mt-1.5 grid gap-1.5">
                    {earlierDone.map((cp) => renderRow(cp, false))}
                  </div>
                </details>
              )}
              {lastDone && renderRow(lastDone)}
              {pendingRows.map((cp) => renderRow(cp))}
            </div>
          </div>
        );
      })()}
    </Panel>
  );
}
