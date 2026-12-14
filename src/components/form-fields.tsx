"use client";

import type { FormField } from "@/lib/types";

const inputCls =
  "w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none";

// Renderizado canónico de los campos de un formulario. Lo comparten la app
// del cliente, la página pública /f/<token> y la vista previa del editor.
export function FormFields({
  fields,
  answers,
  onChange,
}: {
  fields: FormField[];
  answers: Record<string, string>;
  onChange: (key: string, value: string) => void;
}) {
  return (
    <>
      {fields.map((field) => (
        <label key={field.key} className="block space-y-1 text-sm">
          <span className="font-medium">
            {field.label}
            {field.required && <span className="text-danger"> *</span>}
          </span>
          {field.type === "textarea" ? (
            <textarea
              required={field.required}
              rows={3}
              value={answers[field.key] ?? ""}
              onChange={(e) => onChange(field.key, e.target.value)}
              className={inputCls}
            />
          ) : field.type === "select" ? (
            <select
              required={field.required}
              value={answers[field.key] ?? ""}
              onChange={(e) => onChange(field.key, e.target.value)}
              className={`${inputCls} bg-background`}
            >
              <option value="">Elige…</option>
              {(field.options ?? []).map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          ) : field.type === "scale" ? (
            <select
              required={field.required}
              value={answers[field.key] ?? ""}
              onChange={(e) => onChange(field.key, e.target.value)}
              className={`${inputCls} bg-background`}
            >
              <option value="">Elige…</option>
              {Array.from({ length: 10 }, (_, i) => String(i + 1)).map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          ) : field.type === "checkbox" ? (
            <select
              required={field.required}
              value={answers[field.key] ?? ""}
              onChange={(e) => onChange(field.key, e.target.value)}
              className={`${inputCls} bg-background`}
            >
              <option value="">Elige…</option>
              <option value="Sí">Sí</option>
              <option value="No">No</option>
            </select>
          ) : (
            <input
              required={field.required}
              type={
                field.type === "number"
                  ? "number"
                  : field.type === "date"
                    ? "date"
                    : "text"
              }
              step={field.type === "number" ? "0.01" : undefined}
              value={answers[field.key] ?? ""}
              onChange={(e) => onChange(field.key, e.target.value)}
              className={inputCls}
            />
          )}
        </label>
      ))}
    </>
  );
}
