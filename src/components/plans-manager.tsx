"use client";

import { createClient } from "@/lib/supabase/client";
import { mutate } from "@/lib/supabase/must";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import type { CheckinKind, Plan, PlanCheckpoint, PlanPaymentOption } from "@/lib/types";
import { checkpointTitle } from "@/lib/crm";
import { ClipboardList } from "lucide-react";

const eur = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";
const linkBtnCls = "text-xs opacity-60 hover:opacity-100";
const addBtnCls =
  "rounded-button border border-border px-3 py-1.5 text-xs hover:bg-hovered";

export type Draft = {
  full: boolean;
  offerOn: boolean;
  split: boolean;
  price: string;
  offer_price: string;
  installments: string;
  installment_amount: string;
};

export const emptyDraft: Draft = {
  full: false,
  offerOn: false,
  split: false,
  price: "",
  offer_price: "",
  installments: "",
  installment_amount: "",
};

export function validateDraft(d: Draft): string | null {
  if (d.full && !d.price) return "Indica el importe del pago completo.";
  if (d.full && d.offerOn && !d.offer_price)
    return "Indica el precio de oferta o quítala.";
  if (d.split && (!d.installments || !d.installment_amount))
    return "Indica nº de plazos e importe por plazo.";
  return null;
}

export const KIND_LABELS: Record<CheckinKind, string> = {
  control: "Control",
  control_bloque: "Control de bloque",
  llamada: "Llamada",
  renovacion: "Renovación",
  final: "Fin de programa",
  formulario: "Formulario",
};

// Estructura del sheet original: controles de bloque en el 4º y el 8º,
// llamada tras el 6º, renovación tras el 11º, fin de programa en el 13º.
export const STANDARD_STRUCTURE: CheckinKind[] = [
  "control", "control", "control", "control_bloque",
  "control", "control", "llamada", "control", "control_bloque",
  "control", "control", "control", "renovacion", "control", "final",
];

export function draftPayload(d: Draft) {
  return {
    price: d.full ? Number(d.price) : null,
    offer_price: d.full && d.offerOn ? Number(d.offer_price) : null,
    installments: d.split ? Number(d.installments) : null,
    installment_amount: d.split ? Number(d.installment_amount) : null,
  };
}

export function PaymentFormsEditor({
  draft,
  onChange,
}: {
  draft: Draft;
  onChange: (d: Draft) => void;
}) {
  return (
    <div className="space-y-3">
      {draft.full ? (
        <div className="flex flex-wrap items-end gap-2">
          <span className="w-full text-xs font-medium opacity-60">Pago completo</span>
          <label className="w-28 space-y-1 text-sm">
            <span className="text-xs opacity-60">Importe €</span>
            <input
              type="number"
              min="1"
              step="0.01"
              value={draft.price}
              onChange={(e) => onChange({ ...draft, price: e.target.value })}
              className={`${inputCls} w-full`}
            />
          </label>
          {draft.offerOn ? (
            <>
              <label className="w-28 space-y-1 text-sm">
                <span className="text-xs opacity-60">Oferta €</span>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={draft.offer_price}
                  onChange={(e) => onChange({ ...draft, offer_price: e.target.value })}
                  className={`${inputCls} w-full`}
                />
              </label>
              <button
                type="button"
                onClick={() => onChange({ ...draft, offerOn: false, offer_price: "" })}
                className={`${linkBtnCls} pb-2`}
              >
                Quitar oferta
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onChange({ ...draft, offerOn: true })}
              className={`${linkBtnCls} pb-2`}
            >
              Aplicar oferta
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onChange({ ...draft, full: false, offerOn: false, price: "", offer_price: "" })
            }
            className={`${linkBtnCls} pb-2 text-danger`}
          >
            Quitar
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onChange({ ...draft, full: true })}
          className={addBtnCls}
        >
          + Pago completo
        </button>
      )}

      {draft.split ? (
        <div className="flex flex-wrap items-end gap-2">
          <span className="w-full text-xs font-medium opacity-60">Pago fraccionado</span>
          <label className="w-24 space-y-1 text-sm">
            <span className="text-xs opacity-60">Nº plazos</span>
            <input
              type="number"
              min="2"
              max="36"
              value={draft.installments}
              onChange={(e) => onChange({ ...draft, installments: e.target.value })}
              className={`${inputCls} w-full`}
            />
          </label>
          <label className="w-28 space-y-1 text-sm">
            <span className="text-xs opacity-60">€ por plazo</span>
            <input
              type="number"
              min="1"
              step="0.01"
              value={draft.installment_amount}
              onChange={(e) => onChange({ ...draft, installment_amount: e.target.value })}
              className={`${inputCls} w-full`}
            />
          </label>
          <button
            type="button"
            onClick={() =>
              onChange({ ...draft, split: false, installments: "", installment_amount: "" })
            }
            className={`${linkBtnCls} pb-2 text-danger`}
          >
            Quitar
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onChange({ ...draft, split: true })}
          className={addBtnCls}
        >
          + Pago fraccionado
        </button>
      )}
    </div>
  );
}

export function PlansManager({
  plans,
  checkpoints,
  paymentOptions = {},
  forms = [],
  assignedCounts = {},
  canEdit,
}: {
  plans: Plan[];
  checkpoints: Record<string, PlanCheckpoint[]>;
  paymentOptions?: Record<string, PlanPaymentOption[]>;
  forms?: { id: string; name: string }[];
  assignedCounts?: Record<string, number>;
  canEdit: boolean;
}) {
  const formNames = Object.fromEntries(forms.map((f) => [f.id, f.name]));
  const router = useRouter();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [trackingId, setTrackingId] = useState<string | null>(null);
  const [infoId, setInfoId] = useState<string | null>(null);
  const [info, setInfo] = useState({ name: "", months: "", description: "" });
  const [infoError, setInfoError] = useState<string | null>(null);

  function openInfo(p: Plan) {
    setInfoError(null);
    setInfoId(p.id);
    setInfo({
      name: p.name,
      months: String(p.months),
      description: p.description,
    });
  }

  async function saveInfo(id: string) {
    setInfoError(null);
    const m = Number(info.months);
    if (!info.name.trim() || !Number.isInteger(m) || m < 1 || m > 36) {
      setInfoError("Revisa título y duración (1-36 meses).");
      return;
    }
    const { error } = await createClient()
      .from("plans")
      .update({ name: info.name.trim(), months: m, description: info.description })
      .eq("id", id);
    if (error) {
      setInfoError(error.message);
      return;
    }
    setInfoId(null);
    router.refresh();
  }
  const [cpFields, setCpFields] = useState({
    kind: "control" as CheckinKind,
    title: "",
    form_id: "",
  });
  // Lista local del editor abierto: da feedback inmediato al arrastrar y al
  // añadir/quitar, sin esperar al refresh del servidor.
  const [cpItems, setCpItems] = useState<PlanCheckpoint[]>([]);
  const [dragId, setDragId] = useState<string | null>(null);
  // errores de la estructura de seguimiento y de borrar un programa
  const [cpError, setCpError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  function openTracking(p: Plan) {
    setTrackingId(p.id);
    setCpError(null);
    setCpItems(checkpoints[p.id] ?? []);
    setCpFields({ kind: "control", title: "", form_id: "" });
  }

  // ponytail: DnD nativo de HTML5; en táctil no arrastra (edición de admin,
  // escritorio). Si hiciera falta móvil, añadir botones subir/bajar.
  function dragOverRow(targetId: string) {
    if (!dragId || dragId === targetId) return;
    setCpItems((items) => {
      const from = items.findIndex((c) => c.id === dragId);
      const to = items.findIndex((c) => c.id === targetId);
      if (from < 0 || to < 0 || from === to) return items;
      const next = [...items];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }

  async function persistOrder() {
    if (!dragId) return;
    setDragId(null);
    const ordered = cpItems.map((c, i) => ({ ...c, position: i + 1 }));
    setCpItems(ordered);
    setCpError(null);
    const supabase = createClient();
    // dos fases para no chocar con unique(plan_id, position)
    const failed = "No se pudo guardar el orden. Vuelve a abrir la estructura y revísalo.";
    const first = await mutate(
      supabase
        .from("plan_checkpoints")
        .upsert(ordered.map((c, i) => ({ ...c, position: i + 1001 }))),
      failed
    );
    const second = first.error
      ? first
      : await mutate(supabase.from("plan_checkpoints").upsert(ordered), failed);
    if (second.error) setCpError(second.error);
    router.refresh();
  }

  async function addCheckpoint(planId: string, e: React.FormEvent) {
    e.preventDefault();
    if (cpFields.kind === "formulario" && !cpFields.form_id) return;
    const position = (cpItems[cpItems.length - 1]?.position ?? 0) + 1;
    setCpError(null);
    const { data, error } = await mutate(
      createClient()
        .from("plan_checkpoints")
        .insert({
          plan_id: planId,
          position,
          kind: cpFields.kind,
          title: cpFields.title,
          form_id: cpFields.kind === "formulario" ? cpFields.form_id : null,
        })
        .select("*")
        .single()
    );
    if (error !== null) return setCpError(error);
    setCpItems((items) => [...items, data as PlanCheckpoint]);
    setCpFields({ kind: "control", title: "", form_id: "" });
    router.refresh();
  }

  async function addStandardStructure(planId: string) {
    setCpError(null);
    const { data, error } = await mutate(
      createClient()
        .from("plan_checkpoints")
        .insert(
          STANDARD_STRUCTURE.map((kind, i) => ({
            plan_id: planId,
            position: i + 1,
            kind,
          }))
        )
        .select("*")
    );
    if (error !== null) return setCpError(error);
    setCpItems(data as PlanCheckpoint[]);
    router.refresh();
  }

  async function removeCheckpoint(cp: PlanCheckpoint) {
    // con clientes asignados, la pauta solo crece: quitar puntos rompería
    // el seguimiento que ya están rellenando
    if ((assignedCounts[cp.plan_id] ?? 0) > 0) return;
    if (
      !window.confirm(
        "¿Eliminar este punto del seguimiento? Se borra también lo que los clientes tuvieran rellenado en él."
      )
    )
      return;
    setCpError(null);
    const { error } = await mutate(
      createClient().from("plan_checkpoints").delete().eq("id", cp.id),
      "No se pudo eliminar el punto. Inténtalo de nuevo."
    );
    if (error) return setCpError(error);
    setCpItems((items) => items.filter((c) => c.id !== cp.id));
    router.refresh();
  }

  async function remove(p: Plan) {
    const supabase = createClient();
    setListError(null);
    const { count, error: countError } = await supabase
      .from("clients")
      .select("id", { count: "exact", head: true })
      .eq("plan_id", p.id)
      .is("archived_at", null);
    // sin saber cuántos clientes lo tienen no se borra: el aviso de abajo se saltaría
    if (countError) {
      setListError("No se pudo comprobar a quién está asignado. Inténtalo de nuevo.");
      return;
    }
    if (
      count &&
      !window.confirm(
        `«${p.name}» está asignado a ${count} cliente${count === 1 ? "" : "s"}. ` +
          "Si lo eliminas, esos clientes quedarán sin programa de catálogo " +
          "(conservan su historial de pagos). ¿Eliminar el programa?"
      )
    ) {
      return;
    }
    const { error } = await mutate(
      supabase.from("plans").delete().eq("id", p.id),
      "No se pudo eliminar el programa. Inténtalo de nuevo."
    );
    if (error) return setListError(error);
    router.refresh();
  }

  function startEdit(p: Plan) {
    setDraftError(null);
    setEditingId(p.id);
    setOptItems(paymentOptions[p.id] ?? []);
    setOptFields({ label: "", installments: "", installment_amount: "", total: "" });
    setOptError(null);
    setDraft({
      full: p.price != null,
      offerOn: p.offer_price != null,
      split: p.installments != null,
      price: p.price?.toString() ?? "",
      offer_price: p.offer_price?.toString() ?? "",
      installments: p.installments?.toString() ?? "",
      installment_amount: p.installment_amount?.toString() ?? "",
    });
  }

  // Modalidades adicionales del plan (plan_payment_options): lista local del
  // editor abierto para dar feedback inmediato al añadir/quitar.
  const [optItems, setOptItems] = useState<PlanPaymentOption[]>([]);
  const [optFields, setOptFields] = useState({
    label: "",
    installments: "",
    installment_amount: "",
    total: "",
  });
  const [optError, setOptError] = useState<string | null>(null);

  async function addOption(planId: string, e: React.FormEvent) {
    e.preventDefault();
    setOptError(null);
    const n = Number(optFields.installments) || null;
    const amt = Number(optFields.installment_amount) || null;
    // con plazos el total sale solo; sin plazos es un contado alternativo
    const total = n && amt ? n * amt : Number(optFields.total) || null;
    if (!optFields.label.trim() || !total || (n && !amt) || (!n && amt)) {
      setOptError("Indica nombre y total, o nº de plazos con su importe.");
      return;
    }
    const { data, error } = await createClient()
      .from("plan_payment_options")
      .insert({
        plan_id: planId,
        label: optFields.label.trim(),
        total,
        installments: n,
        installment_amount: amt,
      })
      .select("*")
      .single();
    if (error) {
      setOptError(error.message);
      return;
    }
    setOptItems((items) => [...items, data]);
    setOptFields({ label: "", installments: "", installment_amount: "", total: "" });
    router.refresh();
  }

  async function removeOption(o: PlanPaymentOption) {
    if (
      !window.confirm(
        `¿Eliminar la modalidad «${o.label}»? Los clientes que la tuvieran pasan a la modalidad por defecto del programa.`
      )
    )
      return;
    await createClient().from("plan_payment_options").delete().eq("id", o.id);
    setOptItems((items) => items.filter((x) => x.id !== o.id));
    router.refresh();
  }

  async function saveDraft(id: string) {
    setDraftError(null);
    const invalid = validateDraft(draft);
    if (invalid) {
      setDraftError(invalid);
      return;
    }
    const { error } = await createClient()
      .from("plans")
      .update(draftPayload(draft))
      .eq("id", id);
    if (error) {
      setDraftError(error.message);
      return;
    }
    setEditingId(null);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {canEdit && (
        <Link
          href="/programas/nuevo"
          className="inline-block rounded-button bg-action px-4 py-1.5 text-sm font-medium text-action-ink"
        >
          + Crear programa
        </Link>
      )}
      {listError && <p className="text-sm text-danger">{listError}</p>}

      <div className="grid gap-2">
        {plans.map((p) => (
          <div
            key={p.id}
            className="space-y-3 rounded-xl border border-border px-4 py-3 text-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-40">
                <p className="font-medium">{p.name}</p>
                {p.description && <p className="text-xs opacity-60">{p.description}</p>}
              </div>
              <span className="opacity-60">{p.months} meses</span>
              {p.price != null && (
                <span className="font-medium tabular-nums">
                  {p.offer_price ? (
                    <>
                      <s className="opacity-50">{eur.format(p.price)}</s>{" "}
                      {eur.format(p.offer_price)}
                    </>
                  ) : (
                    eur.format(p.price)
                  )}
                </span>
              )}
              {p.installments && p.installment_amount && (
                <span className="rounded-full bg-surface px-2 py-0.5 text-xs">
                  {p.installments} plazos de {eur.format(p.installment_amount)}
                </span>
              )}
              {p.price == null && !p.installments && (
                <span className="rounded-full bg-warning-wash border border-warning/30 px-2 py-0.5 text-xs text-warning-ink">
                  sin forma de pago
                </span>
              )}
              {(assignedCounts[p.id] ?? 0) > 0 && (
                <span className="rounded-full bg-surface px-2 py-0.5 text-xs">
                  {assignedCounts[p.id]} cliente{assignedCounts[p.id] === 1 ? "" : "s"}
                </span>
              )}
              {canEdit && (
                <>
                  <button
                    onClick={() => (infoId === p.id ? setInfoId(null) : openInfo(p))}
                    className={linkBtnCls}
                  >
                    {infoId === p.id ? "Cerrar" : "Editar"}
                  </button>
                  <button
                    onClick={() =>
                      editingId === p.id ? setEditingId(null) : startEdit(p)
                    }
                    className={linkBtnCls}
                  >
                    {editingId === p.id ? "Cerrar" : "Pagos"}
                  </button>
                  <button
                    onClick={() =>
                      trackingId === p.id ? setTrackingId(null) : openTracking(p)
                    }
                    className={linkBtnCls}
                  >
                    {trackingId === p.id
                      ? "Cerrar"
                      : `Seguimiento (${(checkpoints[p.id] ?? []).length})`}
                  </button>
                  <button onClick={() => remove(p)} className={linkBtnCls}>
                    Eliminar
                  </button>
                </>
              )}
            </div>

            {canEdit && infoId === p.id && (
              <div className="space-y-2 border-t border-border pt-3">
                <div className="flex flex-wrap gap-2">
                  <label className="flex-1 min-w-40 space-y-1 text-sm">
                    <span className="text-xs opacity-60">Título</span>
                    <input
                      value={info.name}
                      onChange={(e) => setInfo((f) => ({ ...f, name: e.target.value }))}
                      className={`${inputCls} w-full`}
                    />
                  </label>
                  <label className="w-32 space-y-1 text-sm">
                    <span className="text-xs opacity-60">Duración (meses)</span>
                    <input
                      type="number"
                      min="1"
                      max="36"
                      value={info.months}
                      onChange={(e) =>
                        setInfo((f) => ({ ...f, months: e.target.value }))
                      }
                      className={`${inputCls} w-full`}
                    />
                  </label>
                </div>
                <label className="block space-y-1 text-sm">
                  <span className="text-xs opacity-60">Descripción</span>
                  <textarea
                    rows={2}
                    value={info.description}
                    onChange={(e) =>
                      setInfo((f) => ({ ...f, description: e.target.value }))
                    }
                    className={`${inputCls} w-full`}
                  />
                </label>
                {infoError && <p className="text-sm text-danger">{infoError}</p>}
                <div className="flex gap-2">
                  <button
                    onClick={() => saveInfo(p.id)}
                    className="rounded-button bg-action px-4 py-1.5 text-sm font-medium text-action-ink"
                  >
                    Guardar
                  </button>
                  <button onClick={() => setInfoId(null)} className={linkBtnCls}>
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            {canEdit && editingId === p.id && (
              <div className="space-y-3 border-t border-border pt-3">
                <PaymentFormsEditor draft={draft} onChange={setDraft} />
                {draftError && <p className="text-sm text-danger">{draftError}</p>}
                <div className="flex gap-2">
                  <button
                    onClick={() => saveDraft(p.id)}
                    className="rounded-button bg-action px-4 py-1.5 text-sm font-medium text-action-ink"
                  >
                    Guardar pagos
                  </button>
                  <button onClick={() => setEditingId(null)} className={linkBtnCls}>
                    Cancelar
                  </button>
                </div>

                <div className="space-y-2 border-t border-border pt-3">
                  <p className="text-xs font-medium opacity-60">
                    Otras modalidades del programa
                  </p>
                  <p className="text-xs opacity-50">
                    Formas de pago alternativas (otro fraccionado, precio de
                    campaña…). En la ficha del cliente se elige cuál tiene
                    contratada y los cobros pendientes se calculan contra ella.
                  </p>
                  {optItems.map((o) => (
                    <div
                      key={o.id}
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-1.5"
                    >
                      <span className="flex-1">{o.label}</span>
                      <span className="text-xs opacity-60">
                        {o.installments && o.installment_amount
                          ? `${o.installments} plazos de ${eur.format(o.installment_amount)} · ${eur.format(o.total)}`
                          : eur.format(o.total)}
                      </span>
                      <button onClick={() => removeOption(o)} className={linkBtnCls}>
                        Eliminar
                      </button>
                    </div>
                  ))}
                  <form
                    onSubmit={(e) => addOption(p.id, e)}
                    className="flex flex-wrap items-end gap-2"
                  >
                    <label className="flex-1 min-w-32 space-y-1 text-sm">
                      <span className="text-xs opacity-60">Nombre</span>
                      <input
                        placeholder="p. ej. 4 plazos"
                        value={optFields.label}
                        onChange={(e) =>
                          setOptFields((f) => ({ ...f, label: e.target.value }))
                        }
                        className={`${inputCls} w-full`}
                      />
                    </label>
                    <label className="w-20 space-y-1 text-sm">
                      <span className="text-xs opacity-60">Plazos</span>
                      <input
                        type="number"
                        min="2"
                        max="36"
                        value={optFields.installments}
                        onChange={(e) =>
                          setOptFields((f) => ({ ...f, installments: e.target.value }))
                        }
                        className={`${inputCls} w-full`}
                      />
                    </label>
                    <label className="w-24 space-y-1 text-sm">
                      <span className="text-xs opacity-60">€ por plazo</span>
                      <input
                        type="number"
                        min="1"
                        step="0.01"
                        value={optFields.installment_amount}
                        onChange={(e) =>
                          setOptFields((f) => ({
                            ...f,
                            installment_amount: e.target.value,
                          }))
                        }
                        className={`${inputCls} w-full`}
                      />
                    </label>
                    <label className="w-24 space-y-1 text-sm">
                      <span className="text-xs opacity-60">Total €</span>
                      <input
                        type="number"
                        min="1"
                        step="0.01"
                        placeholder={
                          optFields.installments && optFields.installment_amount
                            ? String(
                                Number(optFields.installments) *
                                  Number(optFields.installment_amount)
                              )
                            : ""
                        }
                        value={optFields.total}
                        onChange={(e) =>
                          setOptFields((f) => ({ ...f, total: e.target.value }))
                        }
                        className={`${inputCls} w-full`}
                      />
                    </label>
                    <button
                      type="submit"
                      className="rounded-button border border-border px-3 py-1.5 text-sm hover:bg-hovered"
                    >
                      Añadir
                    </button>
                  </form>
                  {optError && <p className="text-sm text-danger">{optError}</p>}
                </div>
              </div>
            )}

            {canEdit && trackingId === p.id && (
              <div className="space-y-3 border-t border-border pt-3">
                <p className="text-xs opacity-50">
                  Estructura de seguimiento del programa. Es la misma para todos
                  los clientes que lo tengan asignado; ellos la van rellenando
                  control a control.
                </p>
                {cpError && <p className="text-sm text-danger">{cpError}</p>}
                {(assignedCounts[p.id] ?? 0) > 0 && (
                  <p className="rounded-lg border border-warning/30 bg-warning-wash px-3 py-2 text-xs text-warning-ink">
                    Asignado a {assignedCounts[p.id]} cliente
                    {assignedCounts[p.id] === 1 ? "" : "s"}: los puntos
                    existentes no se pueden quitar (ya forman parte de su
                    pauta); sí puedes añadir nuevos y reordenar.
                  </p>
                )}
                {cpItems.length === 0 && (
                  <button
                    onClick={() => addStandardStructure(p.id)}
                    className={addBtnCls}
                  >
                    Crear estructura estándar (13 controles, 3 bloques)
                  </button>
                )}
                <div className="grid gap-1">
                  {cpItems.map((cp, i) => (
                    <div
                      key={cp.id}
                      draggable
                      onDragStart={(e) => {
                        // Firefox exige setData para iniciar el arrastre
                        e.dataTransfer.setData("text/plain", cp.id);
                        e.dataTransfer.effectAllowed = "move";
                        setDragId(cp.id);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        dragOverRow(cp.id);
                      }}
                      onDrop={(e) => e.preventDefault()}
                      onDragEnd={persistOrder}
                      className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-1.5 cursor-grab active:cursor-grabbing ${
                        dragId === cp.id
                          ? "border-accent bg-accent-soft/40"
                          : "border-border"
                      }`}
                    >
                      <span aria-hidden className="select-none text-xs opacity-40">
                        ⠿
                      </span>
                      <span className="flex-1">
                        {checkpointTitle(
                          { ...cp, position: i + 1 },
                          cpItems.map((c, j) => ({ ...c, position: j + 1 })),
                          formNames
                        )}
                      </span>
                      {cp.kind === "formulario" && cp.form_id && (
                        <span className="rounded-full bg-surface px-2 py-0.5 text-xs">
                          <ClipboardList className="inline h-3.5 w-3.5 shrink-0 align-[-2px]" aria-hidden="true" /> {formNames[cp.form_id] ?? "Formulario"}
                        </span>
                      )}
                      <span className="text-xs opacity-60">{KIND_LABELS[cp.kind]}</span>
                      {(assignedCounts[p.id] ?? 0) === 0 && (
                        <button
                          onClick={() => removeCheckpoint(cp)}
                          className={linkBtnCls}
                        >
                          Eliminar
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {cpItems.length > 1 && (
                  <p className="text-xs opacity-40">
                    Arrastra los puntos para reordenarlos; la numeración se
                    recalcula sola.
                  </p>
                )}
                <form
                  onSubmit={(e) => addCheckpoint(p.id, e)}
                  className="flex flex-wrap items-end gap-2"
                >
                  <label className="space-y-1 text-sm">
                    <span className="text-xs opacity-60">Tipo</span>
                    <select
                      value={cpFields.kind}
                      onChange={(e) =>
                        setCpFields((f) => ({
                          ...f,
                          kind: e.target.value as CheckinKind,
                        }))
                      }
                      className={`${inputCls} w-full bg-background`}
                    >
                      {Object.entries(KIND_LABELS).map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </label>
                  {cpFields.kind === "formulario" && (
                    <label className="flex-1 min-w-40 space-y-1 text-sm">
                      <span className="text-xs opacity-60">Formulario</span>
                      <select
                        required
                        value={cpFields.form_id}
                        onChange={(e) =>
                          setCpFields((f) => ({ ...f, form_id: e.target.value }))
                        }
                        className={`${inputCls} w-full bg-background`}
                      >
                        <option value="">Elegir formulario…</option>
                        {forms.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="flex-1 min-w-40 space-y-1 text-sm">
                    <span className="text-xs opacity-60">Título (opcional)</span>
                    <input
                      placeholder="Se numera solo si lo dejas vacío"
                      value={cpFields.title}
                      onChange={(e) =>
                        setCpFields((f) => ({ ...f, title: e.target.value }))
                      }
                      className={`${inputCls} w-full`}
                    />
                  </label>
                  <button
                    type="submit"
                    className="rounded-button bg-action px-4 py-1.5 text-sm font-medium text-action-ink"
                  >
                    Añadir
                  </button>
                </form>
              </div>
            )}
          </div>
        ))}
        {plans.length === 0 && (
          <p className="text-sm opacity-60">
            Aún no hay programas. Crea el primero para poder asignarlo en ventas y
            renovaciones.
          </p>
        )}
      </div>
    </div>
  );
}
