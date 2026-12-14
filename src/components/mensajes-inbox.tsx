"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type {
  ChatBroadcast,
  ChatThread,
  ChatThreadMessage,
  Client,
  ClientStatus,
  Plan,
  Program,
  ProgramMessage,
} from "@/lib/types";
import { ThreadChat } from "@/components/thread-chat";
import { Users, X } from "lucide-react";

type ClientLite = Pick<Client, "id" | "full_name" | "user_id" | "status">;

const WEEKDAYS = [
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
  "domingo",
];

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none";
const btnCls =
  "rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-40";

// CHT2-02/04/05: bandeja del panel — chats, difusiones y mensajes programados
export function MensajesInbox({
  threads,
  recent,
  unread,
  clients,
  programs,
  plans,
  names,
  programMessages,
  broadcasts,
  myId,
  isAdmin,
  preselected,
}: {
  threads: ChatThread[];
  recent: ChatThreadMessage[];
  unread: Record<string, number>;
  clients: ClientLite[];
  programs: Program[];
  plans: Plan[];
  names: Record<string, string>;
  programMessages: ProgramMessage[];
  broadcasts: ChatBroadcast[];
  myId: string;
  isAdmin: boolean;
  preselected: string | null;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"bandeja" | "difusiones" | "programados">(
    "bandeja"
  );
  const [selected, setSelected] = useState<string | null>(preselected);
  const [history, setHistory] = useState<Record<string, ChatThreadMessage[]>>(
    () => {
      const h: Record<string, ChatThreadMessage[]> = {};
      for (const m of recent) (h[m.thread_id] ??= []).push(m);
      return h;
    }
  );
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const [readLocal, setReadLocal] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const clientName = (id: string | null) =>
    clients.find((c) => c.id === id)?.full_name ?? "Cliente";
  const programName = (id: string | null) =>
    programs.find((p) => p.id === id)?.name ?? "Programa";
  const threadLabel = (t: ChatThread) =>
    t.kind === "directo"
      ? clientName(t.client_id)
      : t.title || programName(t.program_id);

  const lastMsg = (id: string) => history[id]?.[history[id].length - 1];
  const ordered = [...threads].sort((a, b) => {
    const ta = lastMsg(a.id)?.created_at ?? a.created_at;
    const tb = lastMsg(b.id)?.created_at ?? b.created_at;
    return tb.localeCompare(ta);
  });

  // el histórico completo se carga al abrir (recent solo trae lo último)
  async function fetchHistory(id: string) {
    const { data } = await createClient()
      .from("chat_thread_messages")
      .select("*")
      .eq("thread_id", id)
      .order("created_at")
      .limit(200);
    setHistory((h) => ({ ...h, [id]: (data as ChatThreadMessage[]) ?? [] }));
    setLoaded((l) => ({ ...l, [id]: true }));
  }

  function open(id: string) {
    setSelected(id);
    if (!loaded[id]) fetchHistory(id);
  }

  useEffect(() => {
    if (!preselected) return;
    createClient()
      .from("chat_thread_messages")
      .select("*")
      .eq("thread_id", preselected)
      .order("created_at")
      .limit(200)
      .then(({ data }) => {
        setHistory((h) => ({
          ...h,
          [preselected]: (data as ChatThreadMessage[]) ?? [],
        }));
        setLoaded((l) => ({ ...l, [preselected]: true }));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function newChat(clientId: string) {
    if (!clientId) return;
    setError(null);
    const { data, error } = await createClient().rpc("direct_thread", {
      p_client: clientId,
    });
    if (error || !data) {
      setError("No se pudo abrir el chat.");
      return;
    }
    router.refresh();
    open(data);
  }

  async function newGroup(programId: string) {
    if (!programId) return;
    setError(null);
    const { data, error } = await createClient()
      .from("chat_threads")
      .insert({
        kind: "grupo",
        program_id: programId,
        title: programName(programId),
      })
      .select()
      .single();
    if (error || !data) {
      setError("No se pudo crear el grupo.");
      return;
    }
    router.refresh();
    open(data.id);
  }

  const withoutThread = clients.filter(
    (c) => !threads.some((t) => t.client_id === c.id)
  );
  const programsWithoutGroup = programs.filter(
    (p) => !threads.some((t) => t.program_id === p.id)
  );
  const current = threads.find((t) => t.id === selected);

  return (
    <div className="max-w-5xl space-y-4">
      <h1 className="text-xl font-semibold">Mensajes</h1>
      <div className="flex flex-wrap gap-1.5 text-sm">
        {(["bandeja", "difusiones", "programados"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-full px-3 py-1 capitalize ${
              tab === t
                ? "bg-action text-action-ink"
                : "border border-border opacity-70"
            }`}
          >
            {t}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}

      {tab === "bandeja" && (
        <div className="grid items-start gap-4 md:grid-cols-[16rem_1fr]">
          <div className="space-y-2">
            <div className="max-h-[26rem] space-y-0.5 overflow-y-auto rounded-xl border border-border p-1.5">
              {ordered.map((t) => {
                const last = lastMsg(t.id);
                const n = readLocal[t.id] ? 0 : (unread[t.id] ?? 0);
                return (
                  <button
                    key={t.id}
                    onClick={() => open(t.id)}
                    className={`block w-full rounded-button px-2.5 py-2 text-left text-sm ${
                      selected === t.id
                        ? "bg-accent-soft text-accent-strong"
                        : "hover:bg-hovered"
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="flex-1 truncate font-medium">
                        {t.kind === "grupo" && <Users className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />}
                        {threadLabel(t)}
                      </span>
                      {n > 0 && (
                        <span className="rounded-full bg-danger-wash border border-danger/30 px-1.5 text-[10px] font-medium text-danger-ink">
                          {n}
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-xs opacity-50">
                      {last
                        ? last.body || "Adjunto"
                        : "Sin mensajes todavía"}
                    </span>
                  </button>
                );
              })}
              {!ordered.length && (
                <p className="p-3 text-center text-sm opacity-50">
                  Sin conversaciones. Abre un chat con un cliente.
                </p>
              )}
            </div>
            <select
              value=""
              onChange={(e) => newChat(e.target.value)}
              className={`${inputCls} w-full`}
            >
              <option value="">＋ Chat con un cliente…</option>
              {withoutThread.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name}
                </option>
              ))}
            </select>
            <select
              value=""
              onChange={(e) => newGroup(e.target.value)}
              className={`${inputCls} w-full`}
            >
              <option value="">＋ Grupo de un programa…</option>
              {programsWithoutGroup.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            {current && loaded[current.id] ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">
                  {current.kind === "grupo" && <Users className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />}
                  {threadLabel(current)}
                  {current.kind === "grupo" && (
                    <span className="ml-2 text-xs opacity-50">
                      grupo del programa — lo ven todos sus clientes activos
                    </span>
                  )}
                </p>
                <ThreadChat
                  key={current.id}
                  threadId={current.id}
                  myId={myId}
                  initial={history[current.id] ?? []}
                  names={names}
                  heightClass="h-96"
                  onRead={() =>
                    setReadLocal((r) => ({ ...r, [current.id]: true }))
                  }
                />
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-border p-10 text-center text-sm opacity-50">
                {current
                  ? "Cargando conversación…"
                  : "Elige una conversación de la lista."}
              </p>
            )}
          </div>
        </div>
      )}

      {tab === "difusiones" && (
        <BroadcastComposer
          plans={plans}
          programs={programs}
          broadcasts={broadcasts}
          isAdmin={isAdmin}
        />
      )}

      {tab === "programados" && (
        <ProgramMessagesManager
          programs={programs}
          initial={programMessages}
        />
      )}
    </div>
  );
}

// CHT2-04: difusión a un segmento; se entrega como 1:1 en cada hilo
function BroadcastComposer({
  plans,
  programs,
  broadcasts,
  isAdmin,
}: {
  plans: Plan[];
  programs: Program[];
  broadcasts: ChatBroadcast[];
  isAdmin: boolean;
}) {
  const [body, setBody] = useState("");
  // "" = todos los estados (p_status null)
  const [status, setStatus] = useState<ClientStatus | "">("activo");
  const [plan, setPlan] = useState("");
  const [program, setProgram] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setSending(true);
    setResult(null);
    const { data, error } = await createClient().rpc("send_broadcast", {
      p_body: body.trim(),
      p_status: status || null,
      p_plan: plan || null,
      p_program: program || null,
    });
    setSending(false);
    if (error) {
      setResult("No se pudo enviar la difusión.");
      return;
    }
    setResult(`Enviado a ${data} cliente${data === 1 ? "" : "s"}.`);
    setBody("");
  }

  return (
    <div className="max-w-2xl space-y-4">
      <form
        onSubmit={send}
        className="space-y-3 rounded-xl border border-border p-4"
      >
        <p className="text-sm opacity-60">
          El mensaje llega como chat 1:1 a cada cliente del segmento
          {isAdmin ? "" : " (solo tus clientes)"}.
        </p>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Escribe la difusión…"
          rows={3}
          className={`${inputCls} w-full`}
        />
        <div className="flex flex-wrap gap-2 text-sm">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as ClientStatus | "")}
            className={inputCls}
          >
            <option value="activo">Activos</option>
            <option value="pausado">Pausados</option>
            <option value="">Todos los estados</option>
          </select>
          <select
            value={plan}
            onChange={(e) => setPlan(e.target.value)}
            className={inputCls}
          >
            <option value="">Cualquier programa de venta</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={program}
            onChange={(e) => setProgram(e.target.value)}
            className={inputCls}
          >
            <option value="">Cualquier programa de entreno</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" disabled={sending || !body.trim()} className={btnCls}>
          {sending ? "Enviando…" : "Enviar difusión"}
        </button>
        {result && <p className="text-sm">{result}</p>}
      </form>

      {broadcasts.length > 0 && (
        <div className="space-y-1.5">
          <h2 className="text-sm font-medium opacity-60">Últimas difusiones</h2>
          {broadcasts.map((b) => (
            <div
              key={b.id}
              className="rounded-xl border border-border p-3 text-sm"
            >
              <p className="whitespace-pre-wrap">{b.body}</p>
              <p className="mt-1 text-xs opacity-50">
                {new Date(b.created_at).toLocaleDateString("es-ES")} ·{" "}
                {b.recipients} destinatario{b.recipients === 1 ? "" : "s"}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// CHT2-05: mensajes por fase (semana + día) de un programa; los entrega el
// cron /api/cron/mensajes en el chat 1:1 cuando la asignación llega a ese día
function ProgramMessagesManager({
  programs,
  initial,
}: {
  programs: Program[];
  initial: ProgramMessage[];
}) {
  const [items, setItems] = useState(initial);
  const [programId, setProgramId] = useState(programs[0]?.id ?? "");
  const [week, setWeek] = useState(1);
  const [weekday, setWeekday] = useState(1);
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);

  const visible = items.filter((m) => m.program_id === programId);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!programId || !body.trim()) return;
    setSaving(true);
    const { data } = await createClient()
      .from("program_messages")
      .insert({ program_id: programId, week, weekday, body: body.trim() })
      .select()
      .single();
    setSaving(false);
    if (data) {
      setItems((prev) => [...prev, data]);
      setBody("");
    }
  }

  async function remove(id: string) {
    await createClient().from("program_messages").delete().eq("id", id);
    setItems((prev) => prev.filter((m) => m.id !== id));
  }

  return (
    <div className="max-w-2xl space-y-4">
      <p className="text-sm opacity-60">
        Se envían automáticamente por chat a cada cliente cuando su asignación
        del programa llega a esa semana y día.
      </p>
      <select
        value={programId}
        onChange={(e) => setProgramId(e.target.value)}
        className={inputCls}
      >
        {programs.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
        {!programs.length && <option value="">Sin programas</option>}
      </select>

      <div className="space-y-1.5">
        {visible.map((m) => (
          <div
            key={m.id}
            className="flex items-start gap-2 rounded-xl border border-border p-3 text-sm"
          >
            <span className="rounded-full bg-surface px-2 py-0.5 text-xs whitespace-nowrap">
              S{m.week} · {WEEKDAYS[m.weekday - 1]}
            </span>
            <p className="flex-1 whitespace-pre-wrap">{m.body}</p>
            <button
              onClick={() => remove(m.id)}
              title="Eliminar"
              className="opacity-40 hover:opacity-100"
            >
              <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
            </button>
          </div>
        ))}
        {!visible.length && (
          <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm opacity-50">
            Este programa no tiene mensajes programados.
          </p>
        )}
      </div>

      <form onSubmit={add} className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1.5">
            Semana
            <input
              type="number"
              min={1}
              value={week}
              onChange={(e) => setWeek(Math.max(1, Number(e.target.value)))}
              className={`${inputCls} w-16`}
            />
          </label>
          <select
            value={weekday}
            onChange={(e) => setWeekday(Number(e.target.value))}
            className={inputCls}
          >
            {WEEKDAYS.map((d, i) => (
              <option key={d} value={i + 1}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <input
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Mensaje para esa fase del programa…"
            className={`${inputCls} flex-1`}
          />
          <button
            type="submit"
            disabled={saving || !programId || !body.trim()}
            className={btnCls}
          >
            Añadir
          </button>
        </div>
      </form>
    </div>
  );
}
