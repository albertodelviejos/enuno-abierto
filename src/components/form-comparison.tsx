"use client";

import { useState } from "react";
import type { AppForm, FormSubmission } from "@/lib/types";
import { compareAnswers } from "@/lib/client-summary";
import { TZ } from "@/lib/crm";

export function FormComparison({ forms, submissions }: {
  forms: AppForm[];
  submissions: FormSubmission[];
}) {
  const ordered = [...submissions].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const formIds = [...new Set(ordered.map((s) => s.form_id))]
    .filter((id) => ordered.filter((s) => s.form_id === id).length >= 2);
  const [formId, setFormId] = useState("");
  const [leftId, setLeftId] = useState("");
  const [rightId, setRightId] = useState("");
  const selectedFormId = formIds.includes(formId) ? formId : formIds[0];
  const choices = ordered.filter((s) => s.form_id === selectedFormId);
  const right = choices.find((s) => s.id === rightId) ?? choices[0];
  const left = choices.find((s) => s.id === leftId && s.id !== right?.id)
    ?? choices.find((s) => s.id !== right?.id);
  if (!left || !right) return null;
  const form = forms.find((f) => f.id === selectedFormId);
  const rows = compareAnswers(form, left, right);
  const date = (s: FormSubmission) => new Date(s.created_at).toLocaleString("es-ES", {
    timeZone: TZ, dateStyle: "short", timeStyle: "short",
  });
  // compareAnswers ya da texto, pero aquí no se confía en el tipo: una respuesta que no
  // es string (número, null…) no debe romper la sección
  const answer = (value: unknown) => {
    if (value === undefined) return "No consta en esta entrega";
    const text = String(value ?? "");
    return text.trim() === "" ? "Sin respuesta" : text;
  };
  const selectCls = "w-full rounded-lg border border-border bg-background px-2 py-2 text-sm";

  return (
    <details className="rounded-lg border border-border p-3">
      <summary className="cursor-pointer text-sm font-medium">Comparar entregas</summary>
      <div className="mt-4 space-y-4">
        <label className="block space-y-1 text-sm">
          <span>Formulario a comparar</span>
          <select className={selectCls} value={selectedFormId} onChange={(e) => {
            setFormId(e.target.value); setLeftId(""); setRightId("");
          }}>
            {formIds.map((id) => <option key={id} value={id}>
              {forms.find((f) => f.id === id)?.name ?? `Formulario archivado (${id.slice(0, 8)})`}
            </option>)}
          </select>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span>Primera entrega</span>
            <select className={selectCls} value={left.id} onChange={(e) => setLeftId(e.target.value)}>
              {choices.filter((s) => s.id !== right.id).map((s) =>
                <option key={s.id} value={s.id}>{date(s)}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span>Segunda entrega</span>
            <select className={selectCls} value={right.id} onChange={(e) => setRightId(e.target.value)}>
              {choices.map((s) => <option key={s.id} value={s.id}>{date(s)}</option>)}
            </select>
          </label>
        </div>
        <p className="text-xs text-muted">
          Las etiquetas corresponden a la versión actual del formulario. Las preguntas retiradas conservan su identificador.
        </p>
        {rows.length === 0 && <p className="text-sm text-muted">Estas entregas no contienen respuestas.</p>}
        <dl className="divide-y divide-border">
          {rows.map((row) => <div key={row.key} className="py-3 first:pt-0">
            <dt className="mb-2 flex flex-wrap items-center gap-2 text-sm font-medium">
              {row.label}
              {row.changed && <span className="rounded bg-accent-wash px-1.5 py-0.5 text-xs text-accent-ink">Diferente</span>}
            </dt>
            <dd className="grid gap-3 text-sm sm:grid-cols-2">
              {[row.left, row.right].map((value, index) => <div key={index} className="min-w-0 rounded-lg bg-background p-3">
                <p className="mb-1 text-xs text-muted">{date(index === 0 ? left : right)}</p>
                <p className="whitespace-pre-wrap break-words">{answer(value)}</p>
              </div>)}
            </dd>
          </div>)}
        </dl>
      </div>
    </details>
  );
}
