"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AppForm, DayTask } from "@/lib/types";
import { FormFields } from "@/components/form-fields";
import { mutate } from "@/lib/supabase/must";
import { PHOTO_FORMAT_ERROR, PHOTO_TYPES, acceptFor, uploadContentType } from "@/lib/uploads";
import {
  Footprints,
  Play,
  Scale,
  Camera,
  ClipboardList,
  Apple,
  CalendarDays,
  Check,
  Dot,
  type LucideIcon,
} from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-transparent px-2.5 py-1 text-sm outline-none";

// Iconos de línea: el sistema no admite emojis como iconografía.
const ICONO: Record<string, LucideIcon> = {
  cardio: Footprints,
  video: Play,
  body_stats: Scale,
  body_photo: Camera,
  form: ClipboardList,
  nutrition: Apple,
  next_program: CalendarDays,
};

type MetricDef = { id: number; name: string; unit: string };

// Fuera del componente: construir la ruta usa Date.now(), que no puede llamarse durante
// el render (regla del compilador de React).
function rutaFoto(clientId: string, file: File) {
  const limpio = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  return `${clientId}/${Date.now()}-${limpio}`;
}

/**
 * Lo que ese día hay que hacer además del entreno.
 *
 * Nada se guarda por duplicado: si la tarea es pesarse, se escribe en client_metrics —
 * la misma tabla que alimenta las gráficas de evolución— y se da por hecha porque existe
 * ese registro, no porque marquemos una casilla aparte. Igual con las fotos y con los
 * formularios. Solo el cardio y el "visto" de un vídeo, que no tienen respaldo en
 * ninguna tabla, se anotan en client_task_logs.
 *
 * Y se registra aquí mismo, sin salir del día.
 */
export function DayTasks({
  clientId,
  sessionId,
  date,
  tasks,
  metricDefs,
  forms,
  doneIndexes,
  metricDates,
  photoDates,
  submittedFormIds,
}: {
  clientId: string;
  sessionId: string;
  date: string;
  tasks: DayTask[];
  metricDefs: MetricDef[];
  forms: AppForm[];
  doneIndexes: number[];
  metricDates: string[];
  photoDates: string[];
  submittedFormIds: string[];
}) {
  const router = useRouter();
  const [abierta, setAbierta] = useState<number | null>(null);
  const [metrica, setMetrica] = useState({ metric_id: "", value: "" });
  const [respuestas, setRespuestas] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!tasks?.length) return null;

  function hecha(t: DayTask, i: number) {
    if (t.kind === "body_stats") return metricDates.includes(date);
    if (t.kind === "body_photo") return photoDates.includes(date);
    if (t.kind === "form")
      return !!t.ref_id && submittedFormIds.includes(t.ref_id);
    return doneIndexes.includes(i);
  }

  async function marcar(t: DayTask, i: number) {
    setError(null);
    setOcupado(true);
    const { error } = await createClient().from("client_task_logs").insert({
      client_id: clientId,
      session_id: sessionId,
      task_index: i,
      kind: t.kind,
    });
    setOcupado(false);
    if (error) return setError("No se pudo guardar. Inténtalo de nuevo.");
    router.refresh();
  }

  async function desmarcar(i: number) {
    setOcupado(true);
    await createClient()
      .from("client_task_logs")
      .delete()
      .eq("session_id", sessionId)
      .eq("task_index", i);
    setOcupado(false);
    router.refresh();
  }

  async function guardarMetrica(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setOcupado(true);
    const { error } = await createClient().from("client_metrics").insert({
      client_id: clientId,
      metric_id: Number(metrica.metric_id),
      date,
      value: Number(metrica.value),
    });
    setOcupado(false);
    if (error) return setError("No se pudo guardar el registro.");
    setMetrica({ metric_id: "", value: "" });
    setAbierta(null);
    router.refresh();
  }

  async function subirFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    // el bucket solo admite fotos: mejor decirlo aquí que dejar que falle en Storage
    const contentType = uploadContentType(file, PHOTO_TYPES);
    if (!contentType) return setError(PHOTO_FORMAT_ERROR);
    setOcupado(true);
    const supabase = createClient();
    const path = rutaFoto(clientId, file);
    const { error: subida } = await mutate(
      supabase.storage.from("fotos-progreso").upload(path, file, { contentType }),
      "No se pudo subir la foto. Máximo 10 MB."
    );
    if (subida) {
      setOcupado(false);
      return setError(subida);
    }
    // la fecha es la del día del plan, no la de hoy: así la tarea queda cerrada
    const { error: fila } = await supabase
      .from("progress_photos")
      .insert({ client_id: clientId, path, date });
    setOcupado(false);
    if (fila) return setError("No se pudo guardar la foto.");
    setAbierta(null);
    router.refresh();
  }

  async function enviarFormulario(e: React.FormEvent, form: AppForm) {
    e.preventDefault();
    setError(null);
    setOcupado(true);
    const { error } = await createClient().from("form_submissions").insert({
      form_id: form.id,
      client_id: clientId,
      answers: respuestas,
    });
    setOcupado(false);
    if (error) return setError("No se pudo enviar. Inténtalo de nuevo.");
    setRespuestas({});
    setAbierta(null);
    router.refresh();
  }

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium opacity-60">También hoy</p>
      {tasks.map((t, i) => {
        const ok = hecha(t, i);
        const form =
          t.kind === "form" && t.ref_id
            ? forms.find((f) => f.id === t.ref_id)
            : undefined;
        return (
          <div
            key={i}
            className={`rounded-lg border p-2.5 text-sm ${
              ok ? "border-border opacity-60" : "border-border"
            }`}
          >
            <div className="flex items-start gap-2">
              {(() => {
                const Icono = ICONO[t.kind] ?? Dot;
                return (
                  <Icono
                    className="mt-0.5 h-4 w-4 shrink-0 text-muted"
                    aria-hidden="true"
                  />
                );
              })()}
              <div className="flex-1">
                <p className={ok ? "line-through" : "font-medium"}>{t.title}</p>
                {t.text && (
                  <p className="mt-0.5 whitespace-pre-wrap text-xs opacity-70">
                    {t.text}
                  </p>
                )}
              </div>
              {ok ? (
                <button
                  onClick={() =>
                    ["cardio", "video", "next_program"].includes(t.kind)
                      ? desmarcar(i)
                      : undefined
                  }
                  disabled={ocupado}
                  className="text-success"
                  title="Hecho"
                >
                  <Check className="h-5 w-5" aria-label="Hecho" />
                </button>
              ) : (
                <>
                  {t.kind === "cardio" && (
                    <button
                      onClick={() => marcar(t, i)}
                      disabled={ocupado}
                      className="rounded-button border border-border px-2.5 py-1 text-xs"
                    >
                      Hecho
                    </button>
                  )}
                  {t.kind === "video" && t.url && (
                    <a
                      href={t.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => marcar(t, i)}
                      className="rounded-lg border border-border px-2.5 py-1 text-xs"
                    >
                      Ver
                    </a>
                  )}
                  {(t.kind === "body_stats" ||
                    t.kind === "body_photo" ||
                    (t.kind === "form" && form)) && (
                    <button
                      onClick={() => setAbierta(abierta === i ? null : i)}
                      className="rounded-button border border-border px-2.5 py-1 text-xs"
                    >
                      {abierta === i ? "Cerrar" : "Registrar"}
                    </button>
                  )}
                  {t.kind === "form" && !form && (
                    <a
                      href="/app/progreso"
                      className="rounded-lg border border-border px-2.5 py-1 text-xs"
                    >
                      Abrir
                    </a>
                  )}
                  {t.kind === "nutrition" && (
                    <a
                      href="/app/nutricion"
                      className="rounded-lg border border-border px-2.5 py-1 text-xs"
                    >
                      Ver plan
                    </a>
                  )}
                </>
              )}
            </div>

            {t.kind === "video" && t.thumbnail_url && !ok && (
              <a href={t.url} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={t.thumbnail_url}
                  alt=""
                  loading="lazy"
                  className="mt-2 w-full max-w-64 rounded-lg"
                />
              </a>
            )}

            {abierta === i && t.kind === "body_stats" && (
              <form onSubmit={guardarMetrica} className="mt-2 flex flex-wrap gap-2">
                <select
                  required
                  value={metrica.metric_id}
                  onChange={(e) =>
                    setMetrica((m) => ({ ...m, metric_id: e.target.value }))
                  }
                  className={`${inputCls} flex-1 min-w-32`}
                >
                  <option value="">Qué mides…</option>
                  {metricDefs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} {d.unit && `(${d.unit})`}
                    </option>
                  ))}
                </select>
                <input
                  required
                  type="number"
                  step="0.1"
                  inputMode="decimal"
                  placeholder="Valor"
                  value={metrica.value}
                  onChange={(e) =>
                    setMetrica((m) => ({ ...m, value: e.target.value }))
                  }
                  className={`${inputCls} w-24`}
                />
                <button
                  type="submit"
                  disabled={ocupado}
                  className="rounded-button bg-action px-3 py-1 text-sm font-medium text-action-ink"
                >
                  Guardar
                </button>
              </form>
            )}

            {abierta === i && t.kind === "body_photo" && (
              <label className="mt-2 block cursor-pointer rounded-lg border border-dashed border-border p-3 text-center text-xs">
                {ocupado ? "Subiendo…" : "Elegir o hacer foto"}
                <input
                  type="file"
                  accept={acceptFor(PHOTO_TYPES)}
                  onChange={subirFoto}
                  className="hidden"
                />
              </label>
            )}

            {abierta === i && t.kind === "form" && form && (
              <form
                onSubmit={(e) => enviarFormulario(e, form)}
                className="mt-2 space-y-2"
              >
                <FormFields
                  fields={form.fields}
                  answers={respuestas}
                  onChange={(k, v) =>
                    setRespuestas((a) => ({ ...a, [k]: v }))
                  }
                />
                <button
                  type="submit"
                  disabled={ocupado}
                  className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
                >
                  Enviar
                </button>
              </form>
            )}
          </div>
        );
      })}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
