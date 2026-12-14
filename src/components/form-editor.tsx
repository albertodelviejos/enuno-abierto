"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AppForm, FormField, FormFieldMap } from "@/lib/types";
import { FormFields } from "@/components/form-fields";
import { X } from "lucide-react";

// Targets de vínculo válidos según el tipo de campo
function mapOptions(type: FormField["type"]): { value: string; label: string }[] {
  if (type === "text" || type === "textarea")
    return [{ value: "objective", label: "Objetivo del cliente" }];
  if (type === "number")
    return [{ value: "goal", label: "Objetivo medible…" }];
  if (type === "scale")
    return [
      { value: "rating", label: "Nota del programa" },
      { value: "rating_coach", label: "Nota del coach" },
    ];
  return [];
}

function mapValue(map?: FormFieldMap) {
  return map?.target ?? "";
}

const inputCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none";

const slug = (label: string) =>
  label
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40) || "campo";

// Editor de formulario con vista previa en vivo: a la izquierda se construye,
// a la derecha se ve (e interactúa) exactamente como lo verá el cliente.
export function FormEditor({
  form,
  brand = {},
}: {
  form?: AppForm;
  brand?: { name?: string; logo?: string };
}) {
  const router = useRouter();
  const [name, setName] = useState(form?.name ?? "");
  const [fields, setFields] = useState<FormField[]>(form?.fields ?? []);
  const [preview, setPreview] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function update(i: number, patch: Partial<FormField>) {
    setFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  }

  function move(i: number, dir: -1 | 1) {
    setFields((fs) => {
      const next = [...fs];
      const j = i + dir;
      if (j < 0 || j >= next.length) return fs;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  // Campos como los verá el cliente: keys derivadas del texto de la pregunta
  const previewFields = fields
    .filter((f) => f.label.trim())
    .map((f, i) => ({ ...f, key: f.key || `${slug(f.label)}_${i}` }));

  async function save() {
    setError(null);
    setSaved(false);
    if (!name.trim()) {
      setError("Ponle nombre al formulario.");
      return;
    }
    const clean = fields
      .filter((f) => f.label.trim())
      .map((f) => ({
        ...f,
        key: f.key || slug(f.label),
        options: f.type === "select" ? (f.options ?? []) : undefined,
      }));
    const supabase = createClient();
    if (form) {
      const { error } = await supabase
        .from("forms")
        .update({ name: name.trim(), fields: clean })
        .eq("id", form.id);
      if (error) {
        setError("No se pudo guardar.");
        return;
      }
      setSaved(true);
      router.refresh();
    } else {
      const { error } = await supabase
        .from("forms")
        .insert({ name: name.trim(), kind: "custom", fields: clean });
      if (error) {
        setError("No se pudo crear.");
        return;
      }
      router.push("/formularios");
      router.refresh();
    }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <div className="space-y-3">
        <label className="block space-y-1 text-sm">
          <span className="text-xs opacity-60">Nombre del formulario</span>
          <input
            required
            placeholder="p. ej. Check-in quincenal"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={`${inputCls} w-full`}
          />
        </label>

        <div className="space-y-2">
          {fields.map((f, i) => (
            <div
              key={i}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2 text-sm"
            >
              <input
                value={f.label}
                onChange={(e) => update(i, { label: e.target.value })}
                placeholder="Pregunta"
                className={`${inputCls} flex-1 min-w-44`}
              />
              <select
                value={f.type}
                onChange={(e) => {
                  const type = e.target.value as FormField["type"];
                  // un tipo incompatible con el vínculo actual lo limpia
                  const keepMap = mapOptions(type).some(
                    (o) => o.value === f.map?.target
                  );
                  update(i, { type, map: keepMap ? f.map : undefined });
                }}
                className={inputCls}
              >
                <option value="text">Texto corto</option>
                <option value="textarea">Texto largo</option>
                <option value="select">Opciones</option>
                <option value="number">Número</option>
                <option value="scale">Escala 1-10</option>
                <option value="checkbox">Sí / No</option>
                <option value="date">Fecha</option>
              </select>
              {f.type === "select" && (
                <input
                  value={(f.options ?? []).join(", ")}
                  onChange={(e) =>
                    update(i, {
                      options: e.target.value.split(",").map((o) => o.trim()),
                    })
                  }
                  placeholder="Opción 1, Opción 2…"
                  className={`${inputCls} flex-1 min-w-40`}
                />
              )}
              {mapOptions(f.type).length > 0 && (
                <>
                  <select
                    value={mapValue(f.map)}
                    onChange={(e) => {
                      const v = e.target.value;
                      update(i, {
                        map:
                          v === ""
                            ? undefined
                            : v === "goal"
                              ? { target: "goal", goal_name: (f.map as { goal_name?: string })?.goal_name ?? "" }
                              : ({ target: v } as FormFieldMap),
                      });
                    }}
                    title="Vincular la respuesta a un dato del cliente (el coach la revisa antes de aplicarse)"
                    className={inputCls}
                  >
                    <option value="">Sin vínculo</option>
                    {mapOptions(f.type).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  {f.map?.target === "goal" && (
                    <input
                      required
                      value={f.map.goal_name}
                      onChange={(e) =>
                        update(i, { map: { target: "goal", goal_name: e.target.value } })
                      }
                      placeholder="Objetivo (p. ej. Peso)"
                      title="Nombre del objetivo medible del cliente con el que casa"
                      className={`${inputCls} w-36`}
                    />
                  )}
                </>
              )}
              <label className="flex items-center gap-1 text-xs opacity-70">
                <input
                  type="checkbox"
                  checked={!!f.required}
                  onChange={(e) => update(i, { required: e.target.checked })}
                />
                Oblig.
              </label>
              <div className="flex gap-1 text-xs">
                <button onClick={() => move(i, -1)} className="opacity-40 hover:opacity-100">↑</button>
                <button onClick={() => move(i, 1)} className="opacity-40 hover:opacity-100">↓</button>
                <button
                  onClick={() => setFields((fs) => fs.filter((_, j) => j !== i))}
                  className="opacity-40 hover:opacity-100"
                >
                  <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() =>
              setFields((fs) => [
                ...fs,
                { key: "", label: "", type: "text", required: false },
              ])
            }
            className="rounded-button border border-border px-3 py-1.5 text-sm"
          >
            + Campo
          </button>
          <button
            onClick={save}
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
          >
            {form ? "Guardar formulario" : "Crear formulario"}
          </button>
          {saved && <span className="text-sm text-success">Guardado ✓</span>}
          {error && <span className="text-sm text-danger">{error}</span>}
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-border p-4">
        <p className="text-xs font-medium uppercase tracking-wide opacity-40">
          Vista previa — así lo verá el cliente
        </p>
        {(brand.name || brand.logo) && (
          <div className="flex items-center gap-2 text-sm opacity-70">
            {brand.logo && (
              // eslint-disable-next-line @next/next/no-img-element -- data URL
              <img
                src={brand.logo}
                alt=""
                className="h-8 w-8 rounded-lg object-contain"
              />
            )}
            {brand.name && <span className="font-medium">{brand.name}</span>}
          </div>
        )}
        <h2 className="text-lg font-semibold">{name || "Sin título"}</h2>
        {previewFields.length === 0 ? (
          <p className="text-sm opacity-60">
            Añade campos a la izquierda y aparecerán aquí.
          </p>
        ) : (
          <div className="space-y-3">
            <FormFields
              fields={previewFields}
              answers={preview}
              onChange={(key, value) => setPreview((a) => ({ ...a, [key]: value }))}
            />
            <button
              disabled
              className="w-full cursor-not-allowed rounded-button bg-action py-2 text-sm font-medium text-action-ink opacity-50"
              title="Botón de ejemplo: en la vista previa no se envía nada"
            >
              Enviar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
