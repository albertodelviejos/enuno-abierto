"use client";

import { createClient } from "@/lib/supabase/client";
import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "@/lib/types";

// CHT-02: caja de chat de un canal concreto (equipo<->cliente), con Realtime
export function ChatBox({
  channel,
  myId,
  initial,
  names = {},
  placeholder = "Escribe un mensaje…",
}: {
  channel: string;
  myId: string;
  initial: ChatMessage[];
  names?: Record<string, string>;
  placeholder?: string;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const supabase = createClient();
    const sub = supabase
      .channel(`chat-${channel}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
          filter: `channel=eq.${channel}`,
        },
        (payload) => setMessages((m) => [...m, payload.new as ChatMessage])
      )
      .subscribe();
    return () => {
      supabase.removeChannel(sub);
    };
  }, [channel]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setError(null);
    const { error } = await createClient()
      .from("chat_messages")
      .insert({ channel, author_id: myId, body: body.trim() });
    if (error) {
      setError("No se pudo enviar.");
      return;
    }
    setBody("");
  }

  return (
    <div className="space-y-2">
      <div className="h-64 space-y-2 overflow-y-auto rounded-xl border border-border p-3 text-sm">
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
              {m.body}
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
      <form onSubmit={send} className="flex gap-2">
        <input
          placeholder={placeholder}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="flex-1 rounded-lg border border-border bg-transparent px-3 py-2 text-sm outline-none"
        />
        <button
          type="submit"
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          Enviar
        </button>
      </form>
    </div>
  );
}
