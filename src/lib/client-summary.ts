import type { AppForm, ClientSession, FormSubmission } from "./types";
import { addDays, localDate, mondayOf } from "./dates";

/** Calendario de negocio: fechas civiles de Madrid, independientes del servidor. */
export function weekDates(now: Date, timeZone: string) {
  const today = localDate(now, timeZone);
  const monday = mondayOf(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  return { today, days };
}

export function weeklyTraining(
  sessions: Pick<ClientSession, "date" | "status">[],
  days: string[],
  today: string,
) {
  const planned = sessions.filter((s) => days.includes(s.date));
  return {
    planned: planned.length,
    completed: planned.filter((s) => s.status === "completada").length,
    // Hoy todavía puede completarse. No convertir días sin sesión en faltas.
    overdue: planned.filter((s) => s.date < today && s.status === "pendiente").length,
    skipped: planned.filter((s) => s.status === "saltada").length,
  };
}

// Respuesta de un formulario como texto. El tipo dice Record<string, string>, pero
// form_submissions.answers es jsonb y el cliente lo puede insertar directamente (RLS):
// la app Flutter o un import pueden guardar números, booleanos, listas o null. Sin esto,
// un `.trim()` sobre un número rompía la sección de formularios entera.
export function answerText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(answerText).filter(Boolean).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

// Las respuestas de una entrega, o ninguna si `answers` no es un objeto.
function answersOf(s: FormSubmission): Record<string, unknown> {
  const a: unknown = s.answers;
  return typeof a === "object" && a !== null && !Array.isArray(a)
    ? (a as Record<string, unknown>)
    : {};
}

// `left`/`right` son el texto de la respuesta, o undefined si la pregunta no consta en
// esa entrega (no es lo mismo que contestarla en blanco).
export function compareAnswers(
  form: AppForm | undefined,
  left: FormSubmission,
  right: FormSubmission,
) {
  if (left.form_id !== right.form_id) return [];
  const la = answersOf(left);
  const ra = answersOf(right);
  const has = (o: Record<string, unknown>, k: string) =>
    Object.prototype.hasOwnProperty.call(o, k);
  const keys = new Set([...Object.keys(la), ...Object.keys(ra)]);
  const ordered = [...(form?.fields.map((f) => f.key).filter((k) => keys.has(k)) ?? []), ...keys];
  return [...new Set(ordered)].map((key) => {
    const l = has(la, key) ? answerText(la[key]) : undefined;
    const r = has(ra, key) ? answerText(ra[key]) : undefined;
    return {
      key,
      label: form?.fields.find((f) => f.key === key)?.label ?? key,
      left: l,
      right: r,
      changed: l !== r,
    };
  });
}
