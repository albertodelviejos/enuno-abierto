"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ContentPiece, ContentWeek, Profile } from "@/lib/types";
import { Download, Eye, Sparkles, Video, X } from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none";

const STATUS: ContentPiece["status"][] = ["idea", "guion", "grabado", "publicado"];
const STATUS_LABELS: Record<string, string> = {
  idea: "Idea",
  guion: "Guión",
  grabado: "Grabado",
  publicado: "Publicado",
};
const KIND_LABELS: Record<string, string> = {
  post: "Post",
  historia: "Historia",
  anuncio: "Anuncio",
};

function Teleprompter({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 overflow-auto bg-background p-8">
      <button
        onClick={onClose}
        className="fixed right-4 top-4 rounded-button border border-border px-3 py-1.5 text-sm"
      >
        Cerrar <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
      </button>
      <p className="mx-auto max-w-2xl whitespace-pre-wrap pt-10 text-3xl font-medium leading-relaxed">
        {text}
      </p>
    </div>
  );
}

// CNT-02/03/04/06/07/08 + ADS-01/02: piezas con estados, guiones IA,
// iteración con reglas, teleprompter, entrega y métricas manuales
export function ContentBoard({
  pieces,
  weeks,
  team,
}: {
  pieces: ContentPiece[];
  weeks: ContentWeek[];
  team: Profile[];
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<string>("todas");
  const [kindFilter, setKindFilter] = useState<string>("todas");
  const [open, setOpen] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({
    kind: "post",
    title: "",
    hook: "",
    week_id: "",
    campaign: "",
    angle: "",
  });
  const [draft, setDraft] = useState<Partial<ContentPiece>>({});
  const [extra, setExtra] = useState("");
  const [adjust, setAdjust] = useState("");
  const [asRule, setAsRule] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prompter, setPrompter] = useState<string | null>(null);

  const supabase = createClient();

  const visible = pieces.filter((p) => {
    if (filter === "para_grabar" && !(p.status === "guion")) return false;
    if (STATUS.includes(filter as ContentPiece["status"]) && p.status !== filter)
      return false;
    if (kindFilter !== "todas" && p.kind !== kindFilter) return false;
    return true;
  });

  const weekName = (id: string | null) => {
    const w = weeks.find((w) => w.id === id);
    return w ? `${w.kind} — ${w.theme}` : null;
  };

  function openPiece(p: ContentPiece) {
    setOpen(open === p.id ? null : p.id);
    setDraft(p);
    setExtra("");
    setAdjust("");
    setAsRule(false);
    setError(null);
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from("content_pieces").insert({
      ...form,
      week_id: form.week_id || null,
    });
    if (error) {
      setError("No se pudo crear.");
      return;
    }
    setShowNew(false);
    setForm((f) => ({ ...f, title: "", hook: "", campaign: "", angle: "" }));
    router.refresh();
  }

  async function save(id: string, patch: Partial<ContentPiece>) {
    setError(null);
    const { error } = await supabase
      .from("content_pieces")
      .update(patch)
      .eq("id", id);
    if (error) setError("No se pudo guardar.");
    router.refresh();
    return !error;
  }

  async function remove(id: string) {
    setError(null);
    const { error } = await supabase.from("content_pieces").delete().eq("id", id);
    if (error) return setError("No se pudo borrar.");
    setOpen(null);
    router.refresh();
  }

  async function generateScript(p: ContentPiece, mode: "guion" | "ajuste") {
    setError(null);
    setBusy(p.id);
    const res = await fetch("/api/ia", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: mode,
        id: p.id,
        text: mode === "ajuste" ? adjust : extra,
        save_rule: mode === "ajuste" ? asRule : false,
      }),
    });
    setBusy(null);
    if (!res.ok) {
      setError("La IA no pudo generar el guión.");
      return;
    }
    const { output } = await res.json();
    setDraft((d) => ({ ...d, script: output }));
    setAdjust("");
    setAsRule(false);
    router.refresh();
  }

  const withMetrics = pieces.filter((p) => p.reach !== null);
  const topPieces = [...withMetrics]
    .sort((a, b) => (b.reach ?? 0) - (a.reach ?? 0))
    .slice(0, 3);

  return (
    <section className="space-y-3">
      {prompter !== null && (
        <Teleprompter text={prompter} onClose={() => setPrompter(null)} />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-medium">Piezas</h2>
          <p className="text-sm opacity-60">
            Posts, historias y anuncios: de la idea al publicado.
          </p>
        </div>
        <button
          onClick={() => setShowNew((v) => !v)}
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          + Pieza
        </button>
      </div>

      {showNew && (
        <form
          onSubmit={create}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-3"
        >
          <select
            value={form.kind}
            onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}
            className={inputCls}
          >
            {Object.entries(KIND_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <input
            required
            placeholder="Título / idea"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            className={`${inputCls} flex-1 min-w-44`}
          />
          <input
            placeholder="Gancho (opcional)"
            value={form.hook}
            onChange={(e) => setForm((f) => ({ ...f, hook: e.target.value }))}
            className={`${inputCls} min-w-40`}
          />
          <select
            value={form.week_id}
            onChange={(e) => setForm((f) => ({ ...f, week_id: e.target.value }))}
            className={inputCls}
          >
            <option value="">Sin semana</option>
            {weeks.map((w) => (
              <option key={w.id} value={w.id}>
                {new Date(w.week_start).toLocaleDateString("es-ES")} · {w.theme}
              </option>
            ))}
          </select>
          {form.kind === "anuncio" && (
            <>
              <input
                placeholder="Campaña"
                value={form.campaign}
                onChange={(e) =>
                  setForm((f) => ({ ...f, campaign: e.target.value }))
                }
                className={`${inputCls} w-32`}
              />
              <input
                placeholder="Ángulo"
                value={form.angle}
                onChange={(e) => setForm((f) => ({ ...f, angle: e.target.value }))}
                className={`${inputCls} w-32`}
              />
            </>
          )}
          <button
            type="submit"
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
          >
            Crear
          </button>
        </form>
      )}

      <div className="flex flex-wrap gap-1.5 text-xs">
        {["todas", ...STATUS, "para_grabar"].map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={`rounded-full px-2.5 py-1 ${
              filter === s
                ? "bg-action text-action-ink"
                : "border border-border opacity-70"
            }`}
          >
            {s === "todas"
              ? "Todas"
              : s === "para_grabar"
                ? "Para grabar"
                : STATUS_LABELS[s]}
          </button>
        ))}
        <span className="mx-1 opacity-30">|</span>
        {["todas", "post", "historia", "anuncio"].map((k) => (
          <button
            key={k}
            onClick={() => setKindFilter(k)}
            className={`rounded-full px-2.5 py-1 ${
              kindFilter === k
                ? "bg-action text-action-ink"
                : "border border-border opacity-70"
            }`}
          >
            {k === "todas" ? "Todo" : KIND_LABELS[k]}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="grid gap-2">
        {visible.map((p) => (
          <div
            key={p.id}
            className="rounded-xl border border-border p-3 text-sm"
          >
            <button
              onClick={() => openPiece(p)}
              className="flex w-full flex-wrap items-center gap-2 text-left"
            >
              <span className="rounded-full bg-surface px-2 py-0.5 text-xs">
                {KIND_LABELS[p.kind]}
              </span>
              <span className="flex-1 font-medium">{p.title}</span>
              {p.reach !== null && (
                <span className="text-xs opacity-50"><Eye className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> {p.reach}</span>
              )}
              <span className="text-xs">{STATUS_LABELS[p.status]}</span>
              <span>{open === p.id ? "▾" : "▸"}</span>
            </button>
            {weekName(p.week_id) && (
              <p className="mt-0.5 text-xs opacity-50">{weekName(p.week_id)}</p>
            )}

            {open === p.id && (
              <div className="mt-3 space-y-3 border-t border-border  pt-3">
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {STATUS.map((s) => (
                    <button
                      key={s}
                      onClick={() => save(p.id, { status: s })}
                      className={`rounded-full px-2.5 py-1 ${
                        p.status === s
                          ? "bg-action text-action-ink"
                          : "border border-border opacity-70"
                      }`}
                    >
                      {STATUS_LABELS[s]}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="opacity-60">Asignada a</span>
                  <select
                    value={draft.assignee_id ?? ""}
                    onChange={async (e) => {
                      const assignee = e.target.value || null;
                      setDraft((d) => ({ ...d, assignee_id: assignee }));
                      // sin asignación guardada no se avisa a nadie
                      if (!(await save(p.id, { assignee_id: assignee }))) return;
                      if (assignee) {
                        const { error } = await supabase.from("notifications").insert({
                          user_id: assignee,
                          title: "Pieza de contenido asignada",
                          body: p.title,
                          link: "/contenido",
                        });
                        if (error) setError("Asignada, pero no se pudo avisar a la persona.");
                      }
                    }}
                    className={inputCls}
                  >
                    <option value="">Nadie</option>
                    {team.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.full_name || "Sin nombre"}
                      </option>
                    ))}
                  </select>
                  <span className="opacity-60">para el</span>
                  <input
                    type="date"
                    value={draft.due_date ?? ""}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, due_date: e.target.value || null }))
                    }
                    onBlur={() => save(p.id, { due_date: draft.due_date })}
                    className={inputCls}
                  />
                </div>

                <input
                  placeholder="Gancho"
                  value={draft.hook ?? ""}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, hook: e.target.value }))
                  }
                  onBlur={() => save(p.id, { hook: draft.hook })}
                  className={`${inputCls} w-full`}
                />

                <textarea
                  placeholder="Guión (escríbelo o genera con IA)"
                  rows={8}
                  value={draft.script ?? ""}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, script: e.target.value }))
                  }
                  onBlur={() => save(p.id, { script: draft.script })}
                  className={`${inputCls} w-full font-mono text-xs leading-relaxed`}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    placeholder="Indicaciones extra para la IA (opcional)"
                    value={extra}
                    onChange={(e) => setExtra(e.target.value)}
                    className={`${inputCls} flex-1 min-w-44`}
                  />
                  <button
                    onClick={() => generateScript(p, "guion")}
                    disabled={busy === p.id}
                    className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-40"
                  >
                    {busy === p.id ? "Generando…" : <><Sparkles className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Generar guión</>}
                  </button>
                  {(draft.script ?? p.script) && (
                    <button
                      onClick={() => setPrompter(draft.script ?? p.script)}
                      className="rounded-button border border-border px-3 py-1.5 text-sm"
                    >
                      <Video className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Teleprompter
                    </button>
                  )}
                </div>

                {p.script && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2">
                    <input
                      placeholder='Ajuste (ej. "más directo, sin tecnicismos")'
                      value={adjust}
                      onChange={(e) => setAdjust(e.target.value)}
                      className={`${inputCls} flex-1 min-w-44`}
                    />
                    <label className="flex items-center gap-1 text-xs opacity-70">
                      <input
                        type="checkbox"
                        checked={asRule}
                        onChange={(e) => setAsRule(e.target.checked)}
                      />
                      Regla general
                    </label>
                    <button
                      onClick={() => generateScript(p, "ajuste")}
                      disabled={busy === p.id || !adjust.trim()}
                      className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-40"
                    >
                      Regenerar
                    </button>
                  </div>
                )}

                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    placeholder="Notas para el editor"
                    value={draft.editor_notes ?? ""}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, editor_notes: e.target.value }))
                    }
                    onBlur={() => save(p.id, { editor_notes: draft.editor_notes })}
                    className={inputCls}
                  />
                  <input
                    placeholder="URL del archivo final"
                    value={draft.final_url ?? ""}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, final_url: e.target.value }))
                    }
                    onBlur={() => save(p.id, { final_url: draft.final_url })}
                    className={inputCls}
                  />
                </div>
                <textarea
                  placeholder="Caption listo para publicar"
                  rows={2}
                  value={draft.caption ?? ""}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, caption: e.target.value }))
                  }
                  onBlur={() => save(p.id, { caption: draft.caption })}
                  className={`${inputCls} w-full`}
                />

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="opacity-60">Métricas:</span>
                  {(["reach", "likes", "saves", "comments", "dms"] as const).map(
                    (mKey) => (
                      <label key={mKey} className="flex items-center gap-1">
                        <span className="opacity-50">
                          {
                            {
                              reach: "alcance",
                              likes: "likes",
                              saves: "guardados",
                              comments: "comentarios",
                              dms: "DMs",
                            }[mKey]
                          }
                        </span>
                        <input
                          type="number"
                          value={draft[mKey] ?? ""}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              [mKey]:
                                e.target.value === ""
                                  ? null
                                  : Number(e.target.value),
                            }))
                          }
                          onBlur={() => save(p.id, { [mKey]: draft[mKey] })}
                          className={`${inputCls} w-20 px-1.5 py-1`}
                        />
                      </label>
                    )
                  )}
                  <button
                    onClick={() => remove(p.id)}
                    className="ml-auto opacity-40 hover:opacity-100"
                  >
                    Borrar pieza
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
        {!visible.length && (
          <p className="text-sm opacity-60">No hay piezas con ese filtro.</p>
        )}
      </div>

      {withMetrics.length > 0 && (
        <button
          onClick={() => {
            const esc = (v: unknown) =>
              `"${String(v ?? "").replaceAll('"', '""')}"`;
            const rows = [
              ["titulo", "tipo", "estado", "gancho", "alcance", "likes", "guardados", "comentarios", "dms"],
              ...withMetrics.map((p) => [
                p.title, p.kind, p.status, p.hook,
                p.reach, p.likes, p.saves, p.comments, p.dms,
              ]),
            ];
            const csv = rows.map((r) => r.map(esc).join(";")).join("\n");
            const url = URL.createObjectURL(
              new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" })
            );
            const a = document.createElement("a");
            a.href = url;
            a.download = "metricas-contenido.csv";
            a.click();
            URL.revokeObjectURL(url);
          }}
          className="rounded-button border border-border px-3 py-1.5 text-xs"
        >
          <Download className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Exportar métricas (CSV)
        </button>
      )}

      {topPieces.length > 0 && (
        <div className="rounded-xl border border-border p-3 text-sm">
          <p className="mb-1 text-xs font-medium opacity-60">
            Analítica — top por alcance ({withMetrics.length} piezas con métricas)
          </p>
          {topPieces.map((p) => (
            <p key={p.id} className="text-xs">
              <Eye className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> {p.reach} · <b>{p.title}</b>
              {p.hook && <span className="opacity-60"> — gancho: {p.hook}</span>}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
