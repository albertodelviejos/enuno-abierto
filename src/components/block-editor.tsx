"use client";

import { useMemo, useState } from "react";
import type {
  BlockKind,
  Exercise,
  ExercisePrescription,
  SessionBlock,
  SetPrescription,
} from "@/lib/types";
import { ExerciseThumb } from "@/components/exercise-thumb";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";
const miniCls =
  "rounded-md border border-border bg-transparent px-1.5 py-1 text-xs outline-none";

const KIND_LABELS: Record<BlockKind, string> = {
  normal: "Normal",
  superserie: "Superserie",
  circuito: "Circuito",
};

const emptySet: SetPrescription = {
  reps: "10",
  weight: "",
  rpe: "",
  tempo: "",
  rest: "",
  notes: "",
};

function norm(s: string) {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * Buscador de ejercicios. Antes esto era la biblioteca ENTERA pintada como chips: con
 * 664 ejercicios eran 664 botones por bloque, ilegible y lento. Ahora no se pinta nada
 * hasta que escribes, y se muestran los primeros resultados con su miniatura.
 */
function ExercisePicker({
  exercises,
  onPick,
  etiqueta = "Buscar ejercicio para añadir…",
}: {
  exercises: Exercise[];
  onPick: (ex: Exercise) => void;
  etiqueta?: string;
}) {
  const [q, setQ] = useState("");

  const resultados = useMemo(() => {
    const t = norm(q.trim());
    if (t.length < 2) return [];
    return exercises.filter((e) => norm(e.name).includes(t)).slice(0, 8);
  }, [q, exercises]);

  return (
    <div className="space-y-1.5">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={etiqueta}
        className={`${inputCls} w-full`}
      />
      {q.trim().length >= 2 && (
        <div className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {resultados.map((ex) => (
            <button
              key={ex.id}
              onClick={() => {
                onPick(ex);
                setQ("");
              }}
              className="flex w-full items-center gap-2 p-1.5 text-left text-sm hover:bg-hovered"
            >
              <ExerciseThumb
                name={ex.name}
                thumbnailUrl={ex.thumbnail_url}
                videoUrl=""
                className="w-14"
              />
              <span className="flex-1">
                {ex.name}
                {(ex.muscle_group || ex.tags) && (
                  <span className="block text-xs opacity-50">
                    {ex.muscle_group || ex.tags}
                  </span>
                )}
              </span>
            </button>
          ))}
          {!resultados.length && (
            <p className="p-2 text-sm opacity-60">Ningún ejercicio con ese nombre.</p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Editor de los bloques de una sesión. Lo comparten el editor de rutinas y el de días
 * de un programa: antes el de programas solo tenía texto libre más el muro de chips, así
 * que una sesión importada con sus series y su RPE no se veía por ningún lado.
 *
 * Dos modos: 'simple' (texto libre + ejercicios sueltos) y 'detallado' (prescripción por
 * ejercicio con su tabla de series). Se arranca en detallado si los bloques ya la traen.
 */
export function BlockEditor({
  blocks,
  exercises,
  onChange,
  extra,
}: {
  blocks: SessionBlock[];
  exercises: Exercise[];
  onChange: (blocks: SessionBlock[]) => void;
  extra?: React.ReactNode;
}) {
  const [detailed, setDetailed] = useState(
    blocks.some((b) => (b.exercises ?? []).length > 0)
  );

  const exercise = (id: number) => exercises.find((e) => e.id === id);

  function updateBlock(i: number, patch: Partial<SessionBlock>) {
    onChange(blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  }

  function moveBlock(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= blocks.length) return;
    const copia = [...blocks];
    [copia[i], copia[j]] = [copia[j], copia[i]];
    onChange(copia);
  }

  function updatePrescription(
    i: number,
    k: number,
    patch: Partial<ExercisePrescription>
  ) {
    const list = blocks[i].exercises ?? [];
    updateBlock(i, {
      exercises: list.map((p, m) => (m === k ? { ...p, ...patch } : p)),
    });
  }

  function updateSet(
    i: number,
    k: number,
    s: number,
    patch: Partial<SetPrescription>
  ) {
    const sets = (blocks[i].exercises ?? [])[k].sets;
    updatePrescription(i, k, {
      sets: sets.map((x, n) => (n === s ? { ...x, ...patch } : x)),
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex rounded-lg border border-border p-0.5 text-sm">
          {([false, true] as const).map((d) => (
            <button
              key={String(d)}
              onClick={() => setDetailed(d)}
              className={`rounded-md px-3 py-1 ${
                detailed === d ? "bg-action font-medium text-action-ink" : "opacity-60"
              }`}
            >
              {d ? "Detallado" : "Simple"}
            </button>
          ))}
        </div>
        {extra}
      </div>

      {blocks.map((block, i) => (
        <section
          key={i}
          className="space-y-2 rounded-xl border border-border p-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={block.name}
              onChange={(e) => updateBlock(i, { name: e.target.value })}
              placeholder="Nombre del bloque"
              className={`${inputCls} flex-1 min-w-36`}
            />
            <select
              value={block.kind ?? "normal"}
              onChange={(e) =>
                updateBlock(i, { kind: e.target.value as BlockKind })
              }
              className={inputCls}
            >
              {(Object.keys(KIND_LABELS) as BlockKind[]).map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS[k]}
                </option>
              ))}
            </select>
            {(block.kind === "superserie" || block.kind === "circuito") && (
              <label className="flex items-center gap-1 text-xs opacity-70">
                Rondas
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={block.rounds ?? 3}
                  onChange={(e) =>
                    updateBlock(i, { rounds: Number(e.target.value) || 1 })
                  }
                  className={`${miniCls} w-14`}
                />
              </label>
            )}
            <label className="flex items-center gap-1 text-xs opacity-70">
              Descanso (s)
              <input
                type="number"
                min="0"
                step="15"
                value={block.rest_seconds ?? ""}
                onChange={(e) =>
                  updateBlock(i, {
                    rest_seconds: e.target.value
                      ? Number(e.target.value)
                      : undefined,
                  })
                }
                className={`${miniCls} w-16`}
              />
            </label>
            <button
              onClick={() => moveBlock(i, -1)}
              className="text-xs opacity-40 hover:opacity-100"
            >
              ↑
            </button>
            <button
              onClick={() => moveBlock(i, 1)}
              className="text-xs opacity-40 hover:opacity-100"
            >
              ↓
            </button>
            <button
              onClick={() => onChange(blocks.filter((_, j) => j !== i))}
              className="text-xs opacity-40 hover:opacity-100"
            >
              Quitar
            </button>
          </div>

          {!detailed && (
            <>
              <textarea
                value={block.content}
                onChange={(e) => updateBlock(i, { content: e.target.value })}
                placeholder={"3 rondas de:\n10 slow bar passes\n8 trap-3 raises"}
                rows={3}
                className={`${inputCls} w-full`}
              />
              {block.exercise_ids.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {block.exercise_ids.map((id) => {
                    const ex = exercise(id);
                    return (
                      <span
                        key={id}
                        className="flex items-center gap-1.5 rounded-full border border-border py-0.5 pl-0.5 pr-2 text-xs"
                      >
                        <ExerciseThumb
                          name={ex?.name ?? "?"}
                          thumbnailUrl={ex?.thumbnail_url}
                          videoUrl={ex?.video_url}
                          className="w-9"
                        />
                        {ex?.name ?? "Ejercicio eliminado"}
                        <button
                          onClick={() =>
                            updateBlock(i, {
                              exercise_ids: block.exercise_ids.filter(
                                (x) => x !== id
                              ),
                            })
                          }
                          className="opacity-40 hover:opacity-100"
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
              <ExercisePicker
                exercises={exercises}
                onPick={(ex) =>
                  updateBlock(i, {
                    exercise_ids: block.exercise_ids.includes(ex.id)
                      ? block.exercise_ids
                      : [...block.exercise_ids, ex.id],
                  })
                }
              />
            </>
          )}

          {detailed && (
            <div className="space-y-3">
              {(block.exercises ?? []).map((p, k) => (
                <div
                  key={k}
                  className="space-y-2 rounded-lg border border-border p-2.5"
                >
                  <div className="flex items-center gap-2 text-sm">
                    <ExerciseThumb
                      name={exercise(p.exercise_id)?.name ?? "?"}
                      videoUrl={exercise(p.exercise_id)?.video_url}
                      thumbnailUrl={exercise(p.exercise_id)?.thumbnail_url}
                      className="w-20"
                    />
                    <span className="flex-1 font-medium">
                      {exercise(p.exercise_id)?.name ?? "Ejercicio eliminado"}
                      {block.kind === "superserie" && (
                        <span className="ml-1 text-xs opacity-50">
                          {String.fromCharCode(65 + i)}
                          {k + 1}
                        </span>
                      )}
                      {/* los importados traen sus etiquetas en tags, no en muscle_group */}
                      {(exercise(p.exercise_id)?.muscle_group ||
                        exercise(p.exercise_id)?.tags) && (
                        <span className="block text-xs font-normal opacity-50">
                          {exercise(p.exercise_id)?.muscle_group ||
                            exercise(p.exercise_id)?.tags}
                        </span>
                      )}
                    </span>
                    <button
                      onClick={() =>
                        updateBlock(i, {
                          exercises: (block.exercises ?? []).filter(
                            (_, m) => m !== k
                          ),
                        })
                      }
                      className="text-xs opacity-40 hover:opacity-100"
                    >
                      Quitar
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left opacity-50">
                          <th className="pr-2 font-normal">Serie</th>
                          <th className="pr-2 font-normal">Reps</th>
                          <th className="pr-2 font-normal">Peso</th>
                          <th className="pr-2 font-normal">RPE</th>
                          <th className="pr-2 font-normal">Tempo</th>
                          <th className="pr-2 font-normal">Descanso</th>
                          <th className="pr-2 font-normal">Notas</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {p.sets.map((s, n) => (
                          <tr key={n}>
                            <td className="pr-2 opacity-60">{n + 1}</td>
                            {(
                              [
                                ["reps", "w-14"],
                                ["weight", "w-16"],
                                ["rpe", "w-12"],
                                ["tempo", "w-14"],
                                ["rest", "w-14"],
                                ["notes", "w-24"],
                              ] as [keyof SetPrescription, string][]
                            ).map(([key, w]) => (
                              <td key={key} className="pr-2 py-0.5">
                                <input
                                  value={s[key]}
                                  onChange={(e) =>
                                    updateSet(i, k, n, {
                                      [key]: e.target.value,
                                    })
                                  }
                                  className={`${miniCls} ${w}`}
                                />
                              </td>
                            ))}
                            <td>
                              <button
                                onClick={() =>
                                  updatePrescription(i, k, {
                                    sets: p.sets.filter((_, m) => m !== n),
                                  })
                                }
                                className="opacity-40 hover:opacity-100"
                              >
                                ×
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <button
                    onClick={() =>
                      updatePrescription(i, k, {
                        sets: [...p.sets, p.sets.at(-1) ?? emptySet],
                      })
                    }
                    className="text-xs opacity-60 hover:opacity-100"
                  >
                    + Serie
                  </button>
                  <input
                    value={p.notes}
                    onChange={(e) =>
                      updatePrescription(i, k, { notes: e.target.value })
                    }
                    placeholder="Notas del ejercicio (opcional)"
                    className={`${inputCls} w-full`}
                  />
                </div>
              ))}

              <ExercisePicker
                exercises={exercises}
                onPick={(ex) =>
                  updateBlock(i, {
                    exercises: [
                      ...(block.exercises ?? []),
                      {
                        exercise_id: ex.id,
                        notes: "",
                        sets: [emptySet, emptySet, emptySet],
                      },
                    ],
                  })
                }
              />
            </div>
          )}
        </section>
      ))}

      <button
        onClick={() =>
          onChange([
            ...blocks,
            {
              name: `Bloque ${String.fromCharCode(65 + blocks.length)}`,
              content: "",
              exercise_ids: [],
              kind: "normal",
            },
          ])
        }
        className="rounded-button border border-border px-3 py-1.5 text-sm hover:bg-hovered"
      >
        + Bloque
      </button>
    </div>
  );
}
