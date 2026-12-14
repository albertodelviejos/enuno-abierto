"use client";

import { createClient } from "@/lib/supabase/client";
import { useEffect, useRef, useState } from "react";
import type { ChatAttachmentKind, ChatThreadMessage } from "@/lib/types";
import { FileText, Mic, Paperclip, Square } from "lucide-react";
import { mutate } from "@/lib/supabase/must";
import {
  CHAT_ATTACHMENT_TYPES,
  CHAT_FORMAT_ERROR,
  acceptFor,
  extensionFor,
  uploadContentType,
} from "@/lib/uploads";

// CHT2-02/03: caja de chat de un hilo (coach<->cliente o grupo de programa)
// con Realtime, adjuntos vía Storage, notas de voz y marcado de leídos.

// CHT2-06: aviso web push al resto del hilo, fire-and-forget tras insertar. Se manda el
// id del mensaje ya guardado: el servidor comprueba que es nuestro y reciente, y avisa
// con el texto de la base.
function notifyPush(messageId: number) {
  fetch("/api/push/mensaje", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message_id: messageId }),
  }).catch(() => {});
}

function fileKind(type: string): ChatAttachmentKind {
  if (type.startsWith("image/")) return "imagen";
  if (type.startsWith("audio/")) return "audio";
  return "documento";
}

// Los adjuntos viven en un bucket privado: URL firmada bajo demanda
function Attachment({ path, kind }: { path: string; kind: ChatAttachmentKind }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    createClient()
      .storage.from("adjuntos-chat")
      .createSignedUrl(path, 3600)
      .then(({ data }) => {
        if (alive) setUrl(data?.signedUrl ?? null);
      });
    return () => {
      alive = false;
    };
  }, [path]);

  if (!url) return <span className="text-xs opacity-50">Cargando adjunto…</span>;
  if (kind === "imagen") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" className="max-h-60 rounded-lg" />;
  }
  if (kind === "audio") {
    return <audio src={url} controls className="max-w-full" />;
  }
  const name = path.split("/").pop()?.replace(/^\d+-/, "") ?? "documento";
  return (
    <a href={url} target="_blank" className="underline">
      <FileText className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> {name}
    </a>
  );
}

export function ThreadChat({
  threadId,
  myId,
  initial,
  names = {},
  placeholder = "Escribe un mensaje…",
  heightClass = "h-72",
  onRead,
}: {
  threadId: string;
  myId: string;
  initial: ChatThreadMessage[];
  names?: Record<string, string>;
  placeholder?: string;
  heightClass?: string;
  onRead?: () => void;
}) {
  const [messages, setMessages] = useState<ChatThreadMessage[]>(initial);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);

  useEffect(() => {
    const supabase = createClient();
    const sub = supabase
      .channel(`hilo-${threadId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_thread_messages",
          filter: `thread_id=eq.${threadId}`,
        },
        (payload) => {
          const msg = payload.new as ChatThreadMessage;
          setMessages((m) => (m.some((x) => x.id === msg.id) ? m : [...m, msg]));
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(sub);
    };
  }, [threadId]);

  // Con el hilo abierto, todo lo recibido queda leído
  useEffect(() => {
    createClient()
      .from("chat_reads")
      .upsert(
        { thread_id: threadId, user_id: myId, last_read_at: new Date().toISOString() },
        { onConflict: "thread_id,user_id" }
      )
      .then(() => onRead?.());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId, myId, messages.length]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages]);

  async function sendText(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setError(null);
    const msg = body.trim();
    const { data, error } = await createClient()
      .from("chat_thread_messages")
      .insert({ thread_id: threadId, author_id: myId, body: msg })
      .select("id")
      .single();
    if (error) {
      setError("No se pudo enviar.");
      return;
    }
    notifyPush(data.id);
    setBody("");
  }

  async function sendAttachment(file: File | Blob, name: string) {
    setError(null);
    // el bucket tiene lista blanca de tipos: mejor decirlo aquí que dejar que falle en
    // Storage. Sin tipo del navegador, se deduce de la extensión.
    const contentType = uploadContentType({ name, type: file.type }, CHAT_ATTACHMENT_TYPES);
    if (!contentType) {
      setError(CHAT_FORMAT_ERROR);
      return;
    }
    setBusy(true);
    const supabase = createClient();
    const clean = name.replace(/[^\w.\-]+/g, "_").slice(-80);
    const path = `${threadId}/${Date.now()}-${clean}`;
    const { error: upErr } = await mutate(
      supabase.storage.from("adjuntos-chat").upload(path, file, { contentType }),
      "No se pudo subir el adjunto."
    );
    if (upErr) {
      setError(upErr);
      setBusy(false);
      return;
    }
    const { data: msg, error: msgErr } = await supabase
      .from("chat_thread_messages")
      .insert({
        thread_id: threadId,
        author_id: myId,
        body: "",
        attachment_path: path,
        attachment_kind: fileKind(contentType),
      })
      .select("id")
      .single();
    if (msgErr) setError("No se pudo enviar el adjunto.");
    else notifyPush(msg.id);
    setBusy(false);
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError("Máximo 10 MB por adjunto.");
      return;
    }
    await sendAttachment(file, file.name);
  }

  async function toggleRecording() {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        // la extensión, la del formato que grabe este navegador (mp4 en Safari)
        const type = uploadContentType(blob, CHAT_ATTACHMENT_TYPES) ?? "";
        if (blob.size > 0) await sendAttachment(blob, `nota-de-voz.${extensionFor(type)}`);
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
    } catch {
      setError("No se pudo acceder al micrófono.");
    }
  }

  const time = (iso: string) =>
    new Date(iso).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="space-y-2">
      <div
        className={`${heightClass} space-y-2 overflow-y-auto rounded-xl border border-border p-3 text-sm`}
      >
        {messages.map((m) => (
          <div key={m.id} className={m.author_id === myId ? "text-right" : ""}>
            <span
              className={`inline-block max-w-[85%] rounded-xl px-3 py-1.5 text-left ${
                m.author_id === myId
                  ? "bg-action text-action-ink"
                  : "bg-surface"
              }`}
            >
              {m.author_id !== myId && (
                <span className="block text-xs font-medium opacity-60">
                  {names[m.author_id] ?? "Equipo"}
                </span>
              )}
              {m.body && <span className="whitespace-pre-wrap">{m.body}</span>}
              {m.attachment_path && (
                <Attachment path={m.attachment_path} kind={m.attachment_kind} />
              )}
              <span className="block text-right text-[10px] opacity-50">
                {time(m.created_at)}
              </span>
            </span>
          </div>
        ))}
        {!messages.length && (
          <p className="pt-16 text-center text-sm opacity-50">
            Sin mensajes todavía. ¡Rompe el hielo!
          </p>
        )}
        <div ref={bottomRef} />
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <form onSubmit={sendText} className="flex items-center gap-1.5">
        <input
          ref={fileRef}
          type="file"
          accept={acceptFor(CHAT_ATTACHMENT_TYPES)}
          onChange={onFile}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          title="Adjuntar imagen o documento"
          className="rounded-button border border-border px-2.5 py-2 text-sm disabled:opacity-40"
        >
          <Paperclip className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={toggleRecording}
          disabled={busy}
          title={recording ? "Parar y enviar" : "Grabar nota de voz"}
          className={`rounded-button border px-2.5 py-2 text-sm disabled:opacity-40 ${
            recording
              ? "animate-pulse border-danger text-danger"
              : "border-border"
          }`}
        >
          {recording ? <Square className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> : <Mic className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />}
        </button>
        <input
          placeholder={busy ? "Subiendo adjunto…" : placeholder}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          disabled={busy}
          className="min-w-0 flex-1 rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink disabled:opacity-40"
        >
          Enviar
        </button>
      </form>
    </div>
  );
}
