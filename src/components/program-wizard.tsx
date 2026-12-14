"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CheckinKind } from "@/lib/types";
import { type CheckpointLike, checkpointTitle } from "@/lib/crm";
import { ClipboardList, FileText, TriangleAlert } from "lucide-react";
import {
  type Draft,
  emptyDraft,
  validateDraft,
  draftPayload,
  KIND_LABELS,
  STANDARD_STRUCTURE,
  PaymentFormsEditor,
} from "@/components/plans-manager";

const eur = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none";

type Item = { tempId: number; kind: CheckinKind; title: string; form_id: string };

const STEPS = ["Datos", "Pagos", "Seguimiento", "Revisión"] as const;

// Los títulos automáticos reutilizan checkpointTitle con los checkpoints sin guardar
function itemTitles(items: Item[], formNames: Record<string, string>) {
  const fake: CheckpointLike[] = items.map((it, i) => ({
    position: i + 1,
    kind: it.kind,
    title: it.title,
    form_id: it.form_id || null,
  }));
  return fake.map((cp) => checkpointTitle(cp, fake, formNames));
}

export function ProgramWizard({
  forms,
}: {
  forms: { id: string; name: string }[];
}) {
  const router = useRouter();
  const formNames = Object.fromEntries(forms.map((f) => [f.id, f.name]));

  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // paso 1
  const [name, setName] = useState("");
  const [months, setMonths] = useState("4");
  const [description, setDescription] = useState("");
  // paso 2
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  // paso 3
  const [items, setItems] = useState<Item[]>([]);
  const [nextTempId, setNextTempId] = useState(1);
  const [newItem, setNewItem] = useState({
    kind: "control" as CheckinKind,
    title: "",
    form_id: "",
  });
  const [dragId, setDragId] = useState<number | null>(null);

  function stepError(i: number): string | null {
    if (i === 0) {
      if (!name.trim()) return "Ponle título al programa.";
      const m = Number(months);
      if (!Number.isInteger(m) || m < 1 || m > 36)
        return "La duración debe ser de 1 a 36 meses.";
      return null;
    }
    if (i === 1) return validateDraft(draft);
    return null;
  }

  function goTo(i: number) {
    setError(null);
    // para avanzar hay que pasar la validación de los pasos anteriores
    for (let j = 0; j < i; j++) {
      const e = stepError(j);
      if (e) {
        setStep(j);
        setError(e);
        return;
      }
    }
    setStep(i);
  }

  function addStandard() {
    let id = nextTempId;
    setItems(
      STANDARD_STRUCTURE.map((kind) => ({
        tempId: id++,
        kind,
        title: "",
        form_id: "",
      }))
    );
    setNextTempId(id);
  }

  function addItem(e: React.FormEvent) {
    e.preventDefault();
    if (newItem.kind === "formulario" && !newItem.form_id) return;
    setItems((xs) => [
      ...xs,
      {
        tempId: nextTempId,
        kind: newItem.kind,
        title: newItem.title,
        form_id: newItem.kind === "formulario" ? newItem.form_id : "",
      },
    ]);
    setNextTempId((n) => n + 1);
    setNewItem({ kind: "control", title: "", form_id: "" });
  }

  function dragOverRow(targetId: number) {
    if (dragId == null || dragId === targetId) return;
    setItems((xs) => {
      const from = xs.findIndex((x) => x.tempId === dragId);
      const to = xs.findIndex((x) => x.tempId === targetId);
      if (from < 0 || to < 0 || from === to) return xs;
      const next = [...xs];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }

  async function create() {
    setError(null);
    setSaving(true);
    const supabase = createClient();
    const { data: plan, error: planError } = await supabase
      .from("plans")
      .insert({
        name: name.trim(),
        months: Number(months),
        description,
        ...draftPayload(draft),
      })
      .select("id")
      .single();
    if (planError || !plan) {
      setSaving(false);
      setError("No se pudo crear el programa.");
      return;
    }
    if (items.length) {
      const { error: cpError } = await supabase.from("plan_checkpoints").insert(
        items.map((it, i) => ({
          plan_id: plan.id,
          position: i + 1,
          kind: it.kind,
          title: it.title,
          form_id: it.form_id || null,
        }))
      );
      if (cpError) {
        setSaving(false);
        setError("Programa creado, pero falló la estructura. Revísala en Programas.");
        router.push("/programas");
        return;
      }
    }
    router.push("/programas");
    router.refresh();
  }

  const titles = itemTitles(items, formNames);
  const totalFraccionado =
    draft.split && draft.installments && draft.installment_amount
      ? Number(draft.installments) * Number(draft.installment_amount)
      : null;

  return (
    <div className="space-y-6">
      {/* indicador de pasos */}
      <ol className="flex flex-wrap items-center gap-2 text-sm">
        {STEPS.map((label, i) => (
          <li key={label} className="flex items-center gap-2">
            {i > 0 && <span className="h-px w-6 bg-sunken" />}
            <button
              onClick={() => goTo(i)}
              className={`flex items-center gap-2 ${
                i === step ? "font-medium" : "opacity-60 hover:opacity-100"
              }`}
            >
              <span
                className={`grid h-6 w-6 place-items-center rounded-full text-xs ${
                  i < step
                    ? "bg-success-wash border border-success/30 text-success-ink"
                    : i === step
                      ? "bg-action text-action-ink"
                      : "bg-surface"
                }`}
              >
                {i < step ? "✓" : i + 1}
              </span>
              {label}
            </button>
          </li>
        ))}
      </ol>

      {/* paso 1: datos */}
      {step === 0 && (
        <div className="max-w-md space-y-3">
          <label className="block space-y-1 text-sm">
            <span className="text-xs opacity-60">Título</span>
            <input
              autoFocus
              placeholder="p. ej. Transformación 4 meses"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`${inputCls} w-full`}
            />
          </label>
          <label className="block w-40 space-y-1 text-sm">
            <span className="text-xs opacity-60">Duración (meses)</span>
            <input
              type="number"
              min="1"
              max="36"
              value={months}
              onChange={(e) => setMonths(e.target.value)}
              className={`${inputCls} w-full`}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-xs opacity-60">Descripción</span>
            <textarea
              rows={3}
              placeholder="Qué incluye, para quién es…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={`${inputCls} w-full`}
            />
          </label>
        </div>
      )}

      {/* paso 2: pagos */}
      {step === 1 && (
        <div className="max-w-xl space-y-3">
          <p className="text-sm opacity-60">
            Añade una o las dos formas de pago. Puedes dejarlo vacío y
            configurarlo después, pero sin formas de pago el programa no se
            puede vender.
          </p>
          <PaymentFormsEditor draft={draft} onChange={setDraft} />
          {totalFraccionado != null && (
            <p className="text-xs opacity-60">
              Fraccionado: {draft.installments} plazos de{" "}
              {eur.format(Number(draft.installment_amount))} ={" "}
              <b>{eur.format(totalFraccionado)}</b> en total
              {draft.full && draft.price
                ? ` (pago completo: ${eur.format(Number(draft.offerOn && draft.offer_price ? draft.offer_price : draft.price))})`
                : ""}
              . El cobro de plazos es automático (suscripción).
            </p>
          )}
        </div>
      )}

      {/* paso 3: seguimiento */}
      {step === 2 && (
        <div className="max-w-xl space-y-3">
          <p className="text-sm opacity-60">
            La pauta que rellenarán todos los clientes del programa, control a
            control. Arrastra para reordenar; la numeración se recalcula sola.
          </p>
          {items.length === 0 && (
            <button
              onClick={addStandard}
              className="rounded-button border border-border px-3 py-1.5 text-sm hover:bg-hovered"
            >
              Empezar con la estructura estándar (13 controles, 3 bloques)
            </button>
          )}
          <div className="grid gap-1">
            {items.map((it, i) => (
              <div
                key={it.tempId}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", String(it.tempId));
                  e.dataTransfer.effectAllowed = "move";
                  setDragId(it.tempId);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  dragOverRow(it.tempId);
                }}
                onDrop={(e) => e.preventDefault()}
                onDragEnd={() => setDragId(null)}
                className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-1.5 text-sm cursor-grab active:cursor-grabbing ${
                  dragId === it.tempId
                    ? "border-accent bg-accent-soft/40"
                    : "border-border"
                }`}
              >
                <span aria-hidden className="select-none text-xs opacity-40">
                  ⠿
                </span>
                <span className="flex-1">{titles[i]}</span>
                {it.kind === "formulario" && it.form_id && (
                  <span className="rounded-full bg-surface px-2 py-0.5 text-xs">
                    <ClipboardList className="inline h-3.5 w-3.5 shrink-0 align-[-2px]" aria-hidden="true" /> {formNames[it.form_id]}
                  </span>
                )}
                <span className="text-xs opacity-60">{KIND_LABELS[it.kind]}</span>
                <button
                  onClick={() =>
                    setItems((xs) => xs.filter((x) => x.tempId !== it.tempId))
                  }
                  className="text-xs opacity-60 hover:opacity-100"
                >
                  Eliminar
                </button>
              </div>
            ))}
          </div>
          <form onSubmit={addItem} className="flex flex-wrap items-end gap-2">
            <label className="space-y-1 text-sm">
              <span className="text-xs opacity-60">Tipo</span>
              <select
                value={newItem.kind}
                onChange={(e) =>
                  setNewItem((f) => ({ ...f, kind: e.target.value as CheckinKind }))
                }
                className={`${inputCls} bg-background`}
              >
                {Object.entries(KIND_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            {newItem.kind === "formulario" && (
              <label className="flex-1 min-w-40 space-y-1 text-sm">
                <span className="text-xs opacity-60">Formulario</span>
                <select
                  required
                  value={newItem.form_id}
                  onChange={(e) =>
                    setNewItem((f) => ({ ...f, form_id: e.target.value }))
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
                value={newItem.title}
                onChange={(e) =>
                  setNewItem((f) => ({ ...f, title: e.target.value }))
                }
                className={`${inputCls} w-full`}
              />
            </label>
            <button
              type="submit"
              className="rounded-button border border-border px-3 py-2 text-sm hover:bg-hovered"
            >
              + Añadir
            </button>
          </form>
        </div>
      )}

      {/* paso 4: revisión */}
      {step === 3 && (
        <div className="max-w-xl space-y-4">
          <div className="space-y-2 rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex-1 font-medium">{name}</span>
              <span className="text-sm opacity-60">{months} meses</span>
              {draft.full && draft.price && (
                <span className="text-sm font-medium tabular-nums">
                  {draft.offerOn && draft.offer_price ? (
                    <>
                      <s className="opacity-50">{eur.format(Number(draft.price))}</s>{" "}
                      {eur.format(Number(draft.offer_price))}
                    </>
                  ) : (
                    eur.format(Number(draft.price))
                  )}
                </span>
              )}
              {draft.split && draft.installments && draft.installment_amount && (
                <span className="rounded-full bg-surface px-2 py-0.5 text-xs">
                  {draft.installments} plazos de{" "}
                  {eur.format(Number(draft.installment_amount))}
                </span>
              )}
            </div>
            {description && <p className="text-sm opacity-60">{description}</p>}
          </div>

          {!draft.full && !draft.split && (
            <p className="rounded-lg border border-warning/30 bg-warning-wash px-3 py-2 text-sm text-warning-ink">
              <TriangleAlert className="inline h-4 w-4 shrink-0 align-[-3px] text-warning" aria-hidden="true" /> Sin formas de pago: no se podrá vender hasta configurarlas.
            </p>
          )}
          {items.length === 0 ? (
            <p className="rounded-lg border border-warning/30 bg-warning-wash px-3 py-2 text-sm text-warning-ink">
              <TriangleAlert className="inline h-4 w-4 shrink-0 align-[-3px] text-warning" aria-hidden="true" /> Sin estructura de seguimiento: los clientes no tendrán pauta
              que rellenar.
            </p>
          ) : (
            <div className="space-y-1 rounded-xl border border-border p-4">
              <p className="text-xs font-medium uppercase tracking-wide opacity-40">
                Seguimiento · {items.length} puntos
              </p>
              <ol className="space-y-0.5 text-sm">
                {titles.map((t, i) => (
                  <li key={items[i].tempId} className="flex gap-2">
                    <span className="opacity-40">{i + 1}.</span> {t}
                    {items[i].kind === "formulario" && items[i].form_id && (
                      <span className="opacity-60">
                        <FileText className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> {formNames[items[i].form_id]}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}

      {error && <p className="text-sm text-danger">{error}</p>}

      {/* navegación */}
      <div className="flex items-center gap-2 border-t border-border pt-4">
        {step > 0 && (
          <button
            onClick={() => goTo(step - 1)}
            className="rounded-button border border-border px-4 py-2 text-sm hover:bg-hovered"
          >
            ← Atrás
          </button>
        )}
        <div className="flex-1" />
        {step < STEPS.length - 1 ? (
          <button
            onClick={() => goTo(step + 1)}
            className="rounded-button bg-action px-4 py-2 text-sm font-medium text-action-ink"
          >
            Siguiente →
          </button>
        ) : (
          <button
            onClick={create}
            disabled={saving}
            className="rounded-button bg-action px-4 py-2 text-sm font-medium text-action-ink disabled:opacity-50"
          >
            {saving ? "Creando…" : "Crear programa"}
          </button>
        )}
      </div>
    </div>
  );
}
