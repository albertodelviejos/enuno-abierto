"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type {
  ClientSession,
  Exercise,
  ExercisePrescription,
  SessionBlock,
  SetLog,
} from "@/lib/types";

import { ExerciseThumb } from "@/components/exercise-thumb";
import { sinDescanso } from "@/lib/training";
import { StickyNote } from "lucide-react";

const KIND_LABELS = { superserie: "Superserie", circuito: "Circuito" } as const;

function embedUrl(url: string): string | null {
  const yt = url.match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/
  );
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`;
  const vm = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`;
  return null;
}

// un "item" es lo que se recorre en paso a paso: un ejercicio de un bloque,
// o el bloque entero si es de texto libre sin ejercicios
type Item = {
  bi: number;
  ei: number; // -1 = bloque solo texto
  block: SessionBlock;
  prescription: ExercisePrescription | null;
  exerciseId: number | null;
};

type Entry = { reps: string; weight: string; completed: boolean };

export function WorkoutPlayer({
  session,
  exercises,
  logs,
  history,
}: {
  session: ClientSession;
  exercises: Exercise[];
  logs: SetLog[];
  history: SetLog[];
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"lista" | "paso">("lista");
  const [step, setStep] = useState(0);
  const [openVideo, setOpenVideo] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [feel, setFeel] = useState({ rpe: "7", pain: "0", feedback: "" });
  const [error, setError] = useState<string | null>(null);
  const [extraSets, setExtraSets] = useState<Record<string, number>>({});
  const [entries, setEntries] = useState<Record<string, Entry>>(() => {
    const m: Record<string, Entry> = {};
    for (const l of logs) {
      m[`${l.block_index}:${l.exercise_index}:${l.set_no}`] = {
        reps: l.reps === null ? "" : String(l.reps),
        weight: l.weight === null ? "" : String(l.weight),
        completed: l.completed,
      };
    }
    return m;
  });

  const exercise = (id: number | null) =>
    id === null ? undefined : exercises.find((e) => e.id === id);

  const items = useMemo<Item[]>(() => {
    const list: Item[] = [];
    session.blocks.forEach((block, bi) => {
      const detailed = block.exercises ?? [];
      if (detailed.length) {
        detailed.forEach((p, ei) =>
          list.push({ bi, ei, block, prescription: p, exerciseId: p.exercise_id })
        );
      } else if ((block.exercise_ids ?? []).length) {
        block.exercise_ids.forEach((id, ei) =>
          list.push({ bi, ei, block, prescription: null, exerciseId: id })
        );
      } else {
        list.push({ bi, ei: -1, block, prescription: null, exerciseId: null });
      }
    });
    return list;
  }, [session.blocks]);

  const historyByExercise = useMemo(() => {
    const m = new Map<number, SetLog[]>();
    for (const h of history) {
      if (h.exercise_id === null || !h.completed) continue;
      const list = m.get(h.exercise_id) ?? [];
      list.push(h);
      m.set(h.exercise_id, list);
    }
    return m;
  }, [history]);

  function lastMarks(exerciseId: number | null): string | null {
    if (exerciseId === null) return null;
    const list = historyByExercise.get(exerciseId);
    if (!list?.length) return null;
    // marcas de la sesión anterior más reciente (history llega ordenado desc)
    const lastSession = list.filter((l) => l.session_id === list[0].session_id);
    lastSession.sort((a, b) => a.set_no - b.set_no);
    const marks = lastSession
      .map((l) =>
        l.weight !== null && l.weight > 0
          ? `${l.weight}×${l.reps ?? "?"}`
          : `${l.reps ?? "?"} reps`
      )
      .join(" · ");
    const best = Math.max(...list.map((l) => Number(l.weight ?? 0)));
    return best > 0 ? `${marks} (mejor: ${best} kg)` : marks;
  }

  function rowsFor(item: Item): number {
    const key = `${item.bi}:${item.ei}`;
    const logged = Object.keys(entries)
      .filter((k) => k.startsWith(`${key}:`))
      .map((k) => Number(k.split(":")[2]));
    return Math.max(
      item.prescription?.sets.length ?? 0,
      logged.length ? Math.max(...logged) : 0,
      extraSets[key] ?? 0
    );
  }

  function entryFor(item: Item, setNo: number): Entry {
    const target = item.prescription?.sets[setNo - 1];
    return (
      entries[`${item.bi}:${item.ei}:${setNo}`] ?? {
        reps: target?.reps.match(/^\d+/)?.[0] ?? "",
        weight: "",
        completed: false,
      }
    );
  }

  function setEntry(item: Item, setNo: number, patch: Partial<Entry>) {
    const key = `${item.bi}:${item.ei}:${setNo}`;
    setEntries((m) => ({ ...m, [key]: { ...entryFor(item, setNo), ...patch } }));
  }

  async function toggleSet(item: Item, setNo: number) {
    setError(null);
    const entry = entryFor(item, setNo);
    const completed = !entry.completed;
    setEntry(item, setNo, { completed });
    const { error } = await createClient()
      .from("set_logs")
      .upsert(
        {
          client_id: session.client_id,
          session_id: session.id,
          exercise_id: item.exerciseId,
          block_index: item.bi,
          exercise_index: item.ei,
          set_no: setNo,
          reps: entry.reps === "" ? null : Number(entry.reps),
          weight: entry.weight === "" ? null : Number(entry.weight),
          completed,
        },
        { onConflict: "session_id,block_index,exercise_index,set_no" }
      );
    if (error) {
      setEntry(item, setNo, { completed: !completed });
      setError("No se pudo guardar la serie. Inténtalo de nuevo.");
    }
  }

  async function setStatus(status: "completada" | "saltada" | "pendiente") {
    setError(null);
    const { error } = await createClient().rpc("complete_my_session", {
      p_session: session.id,
      p_status: status,
      p_rpe: status === "completada" ? Number(feel.rpe) : null,
      p_pain: status === "completada" ? Number(feel.pain) : null,
      p_feedback: status === "completada" ? feel.feedback : "",
    });
    if (error) {
      setError("No se pudo guardar. Inténtalo de nuevo.");
      return;
    }
    setFinishing(false);
    router.refresh();
  }

  function setsTable(item: Item) {
    const rows = rowsFor(item);
    const key = `${item.bi}:${item.ei}`;
    return (
      <div className="space-y-1.5">
        {Array.from({ length: rows }, (_, n) => n + 1).map((setNo) => {
          const target = item.prescription?.sets[setNo - 1];
          const entry = entryFor(item, setNo);
          const targetTxt = target
            ? [
                target.reps && `${target.reps} reps`,
                target.weight,
                target.rpe && `RPE ${target.rpe}`,
                target.tempo && `tempo ${target.tempo}`,
                !sinDescanso(target.rest) && `desc. ${target.rest}`,
                target.notes,
              ]
                .filter(Boolean)
                .join(" · ")
            : null;
          return (
            <div key={setNo} className="flex items-center gap-2 text-sm">
              <span className="w-4 text-xs opacity-50">{setNo}</span>
              <span className="flex-1 text-xs opacity-70">
                {targetTxt ?? "Serie libre"}
              </span>
              <input
                type="number"
                inputMode="numeric"
                placeholder="reps"
                value={entry.reps}
                onChange={(e) => setEntry(item, setNo, { reps: e.target.value })}
                className="w-14 rounded-md border border-border bg-transparent px-1.5 py-1 text-xs outline-none"
              />
              <input
                type="number"
                inputMode="decimal"
                step="0.5"
                placeholder="kg"
                value={entry.weight}
                onChange={(e) =>
                  setEntry(item, setNo, { weight: e.target.value })
                }
                className="w-16 rounded-md border border-border bg-transparent px-1.5 py-1 text-xs outline-none"
              />
              <button
                onClick={() => toggleSet(item, setNo)}
                className={`h-7 w-7 rounded-full text-sm ${
                  entry.completed
                    ? "bg-action text-action-ink"
                    : "border border-border opacity-60"
                }`}
              >
                ✓
              </button>
            </div>
          );
        })}
        <button
          onClick={() =>
            setExtraSets((m) => ({ ...m, [key]: rowsFor(item) + 1 }))
          }
          className="text-xs opacity-60 hover:opacity-100"
        >
          + Serie
        </button>
      </div>
    );
  }

  function itemCard(item: Item, withVideo: boolean) {
    const ex = exercise(item.exerciseId);
    const marks = lastMarks(item.exerciseId);
    const video = ex?.video_url ? embedUrl(ex.video_url) : null;
    const videoKey = `${item.bi}:${item.ei}`;
    if (item.ei === -1) {
      return (
        <p className="whitespace-pre-wrap text-sm opacity-80">
          {item.block.content || "Bloque sin contenido."}
        </p>
      );
    }
    return (
      <div className="space-y-2">
        <div className="flex items-start gap-3">
          {/* si el vídeo ya se está viendo, la miniatura sobra */}
          {ex && !(withVideo || openVideo === videoKey) && (
            <button
              onClick={() =>
                setOpenVideo(openVideo === videoKey ? null : videoKey)
              }
              disabled={!ex.video_url}
              className="shrink-0"
              title={ex.video_url ? "Ver el vídeo" : undefined}
            >
              <ExerciseThumb
                name={ex.name}
                thumbnailUrl={ex.thumbnail_url}
                videoUrl=""
                className="w-24"
              />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium leading-snug">
              {ex?.name ?? "Ejercicio"}
            </p>
            {(ex?.muscle_group || ex?.tags) && (
              <p className="text-xs opacity-50">
                {ex?.muscle_group || ex?.tags}
              </p>
            )}
            {ex?.video_url && !withVideo && (
              <button
                onClick={() =>
                  setOpenVideo(openVideo === videoKey ? null : videoKey)
                }
                className="mt-1 text-xs underline opacity-60"
              >
                {openVideo === videoKey ? "Ocultar vídeo" : "Ver vídeo"}
              </button>
            )}
          </div>
        </div>
        {ex?.video_url &&
          (withVideo || openVideo === videoKey) &&
          (video ? (
            <iframe
              src={video}
              allowFullScreen
              className="aspect-video w-full rounded-xl border-0"
            />
          ) : (
            <a
              href={ex.video_url}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-sm underline opacity-70"
            >
              Ver vídeo del ejercicio
            </a>
          ))}
        {ex?.technique && (
          <p className="whitespace-pre-wrap text-xs opacity-70">
            {ex.technique}
          </p>
        )}
        {item.prescription?.notes && (
          <p className="text-xs opacity-70"><StickyNote className="inline h-3.5 w-3.5 shrink-0 align-[-2px] text-muted" aria-hidden="true" /> {item.prescription.notes}</p>
        )}
        {marks && <p className="text-xs opacity-60">Última vez: {marks}</p>}
        {setsTable(item)}
      </div>
    );
  }

  function blockHeading(block: SessionBlock) {
    const kind =
      block.kind === "superserie" || block.kind === "circuito"
        ? KIND_LABELS[block.kind]
        : null;
    // sin nombre ni tipo ni descanso no hay nada que anunciar: fuera la línea vacía
    if (!block.name?.trim() && !kind && !block.rest_seconds) return null;
    return (
      <p className="text-xs font-medium uppercase tracking-wide opacity-50">
        {block.name}
        {kind && ` · ${kind}${block.rounds ? ` ×${block.rounds}` : ""}`}
        {block.rest_seconds ? ` · descanso ${block.rest_seconds} s` : ""}
      </p>
    );
  }

  const current = items[Math.min(step, items.length - 1)];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">{session.title}</h1>
        <p className="text-sm capitalize opacity-60">
          {new Date(session.date).toLocaleDateString("es-ES", {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
          {session.status === "completada" && " · completada"}
          {session.status === "saltada" && " · saltada"}
        </p>
      </div>

      <div className="flex rounded-lg border border-border p-0.5 text-sm">
        {(["lista", "paso"] as const).map((m) => (
          <button
            key={m}
            onClick={() => setMode(m)}
            className={`flex-1 rounded-md px-3 py-1 ${
              mode === m ? "bg-action font-medium text-action-ink" : "opacity-60"
            }`}
          >
            {m === "lista" ? "Lista" : "Paso a paso"}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      {mode === "lista" && (
        <div className="space-y-3">
          {session.blocks.map((block, bi) => (
            <section
              key={bi}
              className="space-y-3 rounded-xl border border-border p-3"
            >
              {blockHeading(block)}
              {block.content && (
                <p className="whitespace-pre-wrap text-sm opacity-80">
                  {block.content}
                </p>
              )}
              {items
                .filter((it) => it.bi === bi && it.ei !== -1)
                .map((it) => (
                  <div
                    key={`${it.bi}:${it.ei}`}
                    className="border-t border-border  pt-3 first:border-0 first:pt-0"
                  >
                    {itemCard(it, false)}
                  </div>
                ))}
            </section>
          ))}
        </div>
      )}

      {mode === "paso" && current && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-sm">
            <button
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={step === 0}
              className="rounded-button border border-border px-3 py-1 disabled:opacity-30"
            >
              ← Anterior
            </button>
            <span className="opacity-60">
              {Math.min(step + 1, items.length)} / {items.length}
            </span>
            <button
              onClick={() => setStep((s) => Math.min(items.length - 1, s + 1))}
              disabled={step >= items.length - 1}
              className="rounded-button border border-border px-3 py-1 disabled:opacity-30"
            >
              Siguiente →
            </button>
          </div>
          <section className="space-y-3 rounded-xl border border-border p-3">
            {blockHeading(current.block)}
            {itemCard(current, true)}
          </section>
        </div>
      )}

      {session.status === "pendiente" && !finishing && (
        <div className="flex gap-2">
          <button
            onClick={() => setFinishing(true)}
            className="flex-1 rounded-button bg-action py-2 text-sm font-medium text-action-ink"
          >
            Terminar sesión
          </button>
          <button
            onClick={() => setStatus("saltada")}
            className="rounded-button border border-border px-3 text-xs opacity-70"
          >
            Saltar
          </button>
        </div>
      )}

      {finishing && (
        <div className="space-y-3 rounded-xl border border-border p-3">
          <label className="block">
            <span className="text-xs opacity-60">
              Esfuerzo (RPE): <b>{feel.rpe}</b>/10
            </span>
            <input
              type="range"
              min="1"
              max="10"
              value={feel.rpe}
              onChange={(e) => setFeel((f) => ({ ...f, rpe: e.target.value }))}
              className="w-full accent-current"
            />
          </label>
          <label className="block">
            <span className="text-xs opacity-60">
              Dolor: <b>{feel.pain}</b>/10
            </span>
            <input
              type="range"
              min="0"
              max="10"
              value={feel.pain}
              onChange={(e) => setFeel((f) => ({ ...f, pain: e.target.value }))}
              className="w-full accent-current"
            />
          </label>
          <textarea
            placeholder="¿Cómo ha ido? (opcional)"
            value={feel.feedback}
            onChange={(e) =>
              setFeel((f) => ({ ...f, feedback: e.target.value }))
            }
            rows={2}
            className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none"
          />
          <button
            onClick={() => setStatus("completada")}
            className="w-full rounded-button bg-action py-2 text-sm font-medium text-action-ink"
          >
            Guardar y terminar
          </button>
        </div>
      )}

      {session.status !== "pendiente" && (
        <div className="flex items-center justify-between">
          {session.status === "completada" && session.rpe !== null ? (
            <span className="text-xs opacity-60">
              RPE {session.rpe} · dolor {session.pain}
            </span>
          ) : (
            <span />
          )}
          <button
            onClick={() => setStatus("pendiente")}
            className="text-xs opacity-40 hover:opacity-100"
          >
            Reabrir
          </button>
        </div>
      )}
    </div>
  );
}
