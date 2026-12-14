import type { SetPrescription } from "@/lib/types";

// Harbiz guardaba el descanso como "0" cuando no había, así que al importar quedaron
// miles de "desc. 0 s". Un cero no es información: se oculta.
export function sinDescanso(rest: string | undefined) {
  return !rest || /^0\s*(s|seg|segundos|")?$/i.test(rest.trim());
}

/**
 * Resume las series objetivo en una línea: "3 × 8 · RPE 8 · 90 s".
 * Si las series no son iguales, las enumera: "12 / 10 / 8".
 */
export function resumenSeries(sets: SetPrescription[] | undefined): string {
  if (!sets?.length) return "";
  const reps = sets.map((s) => (s.reps ?? "").trim()).filter(Boolean);
  const todasIguales =
    reps.length === sets.length && new Set(reps).size === 1;
  const cabeza = todasIguales
    ? `${sets.length} × ${reps[0]}`
    : reps.length
      ? reps.join(" / ")
      : `${sets.length} serie${sets.length !== 1 ? "s" : ""}`;

  const s = sets[0];
  const extras = [
    (s.weight ?? "").trim(),
    (s.rpe ?? "").trim() && `RPE ${(s.rpe ?? "").trim()}`,
    (s.tempo ?? "").trim() && `tempo ${(s.tempo ?? "").trim()}`,
    !sinDescanso(s.rest) && `${(s.rest ?? "").trim()} desc.`,
  ].filter(Boolean);

  return [cabeza, ...extras].join(" · ");
}
