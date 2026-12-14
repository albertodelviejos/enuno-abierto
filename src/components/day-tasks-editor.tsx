"use client";

import { useState } from "react";
import type {
  AppForm,
  CardioTemplate,
  DayTask,
  DayTaskKind,
  VideoSession,
} from "@/lib/types";
import {
  Footprints,
  Play,
  Scale,
  Camera,
  ClipboardList,
  Apple,
  CalendarDays,
  Dot,
  type LucideIcon,
} from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-transparent px-2.5 py-1 text-sm outline-none";

// Iconos de línea: el sistema no admite emojis como iconografía.
const TIPOS: { kind: DayTaskKind; label: string; Icono: LucideIcon }[] = [
  { kind: "cardio", label: "Cardio", Icono: Footprints },
  { kind: "video", label: "Vídeo formativo", Icono: Play },
  { kind: "body_stats", label: "Peso y medidas", Icono: Scale },
  { kind: "body_photo", label: "Fotos de progreso", Icono: Camera },
  { kind: "form", label: "Formulario", Icono: ClipboardList },
  { kind: "nutrition", label: "Plan de nutrición", Icono: Apple },
  { kind: "next_program", label: "Empieza el siguiente programa", Icono: CalendarDays },
];

const icono = (k: string) => TIPOS.find((t) => t.kind === k)?.Icono ?? Dot;

/**
 * Lo que el cliente tiene que hacer ese día además del entreno.
 *
 * Los tipos que se apoyan en algo del propio EnUno (formulario, cardio, vídeo) guardan
 * su ref_id, y el título y el texto viajan denormalizados para que la app del cliente
 * los pinte sin consultar nada y no se rompa si luego borras la ficha.
 */
export function DayTasksEditor({
  tasks,
  onChange,
  cardios,
  videos,
  forms,
}: {
  tasks: DayTask[];
  onChange: (tasks: DayTask[]) => void;
  cardios: CardioTemplate[];
  videos: VideoSession[];
  forms: AppForm[];
}) {
  const [nuevo, setNuevo] = useState<DayTaskKind | "">("");

  function actualizar(i: number, patch: Partial<DayTask>) {
    onChange(tasks.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  }

  function mover(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= tasks.length) return;
    const copia = [...tasks];
    [copia[i], copia[j]] = [copia[j], copia[i]];
    onChange(copia);
  }

  function anadir(kind: DayTaskKind) {
    const base = TIPOS.find((t) => t.kind === kind)!;
    onChange([...tasks, { kind, title: base.label, text: "" }]);
    setNuevo("");
  }

  return (
    <div className="space-y-2 rounded-xl border border-border p-3">
      <p className="text-sm font-medium opacity-60">
        Tareas del día{" "}
        <span className="font-normal opacity-70">
          — además del entreno; el cliente las ve y las registra desde su plan
        </span>
      </p>

      {tasks.map((t, i) => {
        const sinFormulario = t.kind === "form" && !t.ref_id;
        return (
          <div
            key={i}
            className={`space-y-2 rounded-lg border p-2.5 ${
              sinFormulario ? "border-warning/60" : "border-border"
            }`}
          >
            <div className="flex items-center gap-2">
              {(() => {
                const Icono = icono(t.kind);
                return (
                  <Icono className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                );
              })()}
              <input
                value={t.title}
                onChange={(e) => actualizar(i, { title: e.target.value })}
                placeholder="Título de la tarea"
                className={`${inputCls} flex-1`}
              />
              <button
                onClick={() => mover(i, -1)}
                className="text-xs opacity-40 hover:opacity-100"
              >
                ↑
              </button>
              <button
                onClick={() => mover(i, 1)}
                className="text-xs opacity-40 hover:opacity-100"
              >
                ↓
              </button>
              <button
                onClick={() => onChange(tasks.filter((_, j) => j !== i))}
                className="text-xs opacity-40 hover:opacity-100"
              >
                Quitar
              </button>
            </div>

            {t.kind === "cardio" && (
              <div className="flex flex-wrap gap-2">
                <select
                  value={t.ref_id ?? ""}
                  onChange={(e) => {
                    const c = cardios.find((x) => x.id === e.target.value);
                    actualizar(i, {
                      ref_id: e.target.value || null,
                      title: c ? c.name : t.title,
                    });
                  }}
                  className={`${inputCls} w-44`}
                >
                  <option value="">Sin ficha</option>
                  {cardios.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  value={t.text ?? ""}
                  onChange={(e) => actualizar(i, { text: e.target.value })}
                  placeholder="Objetivo del día (al menos 10.000 pasos…)"
                  className={`${inputCls} flex-1 min-w-52`}
                />
              </div>
            )}

            {t.kind === "video" && (
              <select
                value={t.ref_id ?? ""}
                onChange={(e) => {
                  const v = videos.find((x) => x.id === e.target.value);
                  actualizar(i, {
                    ref_id: e.target.value || null,
                    title: v ? v.title : t.title,
                    url: v?.url ?? "",
                    thumbnail_url: v?.thumbnail_url ?? "",
                  });
                }}
                className={`${inputCls} w-full`}
              >
                <option value="">Elige el vídeo…</option>
                {videos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title}
                  </option>
                ))}
              </select>
            )}

            {t.kind === "form" && (
              <>
                <select
                  value={t.ref_id ?? ""}
                  onChange={(e) =>
                    actualizar(i, { ref_id: e.target.value || null })
                  }
                  className={`${inputCls} w-full`}
                >
                  <option value="">Elige el formulario…</option>
                  {forms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
                {sinFormulario && (
                  <p className="text-xs text-warning">
                    Sin formulario asignado: el cliente solo verá el título y un
                    enlace a su progreso.
                  </p>
                )}
              </>
            )}

            {(t.kind === "body_stats" ||
              t.kind === "body_photo" ||
              t.kind === "nutrition" ||
              t.kind === "next_program") && (
              <input
                value={t.text ?? ""}
                onChange={(e) => actualizar(i, { text: e.target.value })}
                placeholder="Nota para el cliente (opcional)"
                className={`${inputCls} w-full`}
              />
            )}
          </div>
        );
      })}

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={nuevo}
          onChange={(e) => e.target.value && anadir(e.target.value as DayTaskKind)}
          className={inputCls}
        >
          <option value="">+ Añadir tarea…</option>
          {TIPOS.map((t) => (
            <option key={t.kind} value={t.kind}>
              {t.label}
            </option>
          ))}
        </select>
        {!tasks.length && (
          <span className="text-xs opacity-50">
            Este día solo tiene el entrenamiento.
          </span>
        )}
      </div>
    </div>
  );
}
