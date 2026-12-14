"use client";

import { createClient } from "@/lib/supabase/client";
import { useEffect, useRef, useState } from "react";
import type { ChatMessage, Profile } from "@/lib/types";

const CHANNELS = ["general", "clínica", "comercial", "marketing"];

// CHT-01: chat interno por canales con Supabase Realtime (texto)
export function TeamChat({
  initial,
  team,
  myId,
}: {
  initial: ChatMessage[];
  team: Profile[];
  myId: string;
}) {
  const [channel, setChannel] = useState("general");
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const [body, setBody] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const supabase = createClient();
    const sub = supabase
      .channel("team-chat")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "chat_messages" },
        (payload) => {
          setMessages((m) => [...m, payload.new as ChatMessage]);
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(sub);
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, channel]);

  const authorName = (id: string) =>
    team.find((t) => t.id === id)?.full_name?.split(" ")[0] || "?";

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    await createClient()
      .from("chat_messages")
      .insert({ channel, author_id: myId, body: body.trim() });
    setBody("");
  }

  const visible = messages.filter((m) => m.channel === channel);

  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-medium">Chat del equipo</h2>
      </div>
      <div className="flex flex-wrap gap-1.5 text-xs">
        {CHANNELS.map((c) => (
          <button
            key={c}
            onClick={() => setChannel(c)}
            className={`rounded-full px-2.5 py-1 ${
              channel === c
                ? "bg-action text-action-ink"
                : "border border-border opacity-70"
            }`}
          >
            # {c}
          </button>
        ))}
      </div>

      <div className="h-72 space-y-2 overflow-y-auto rounded-xl border border-border p-3 text-sm">
        {visible.map((m) => (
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
                  {authorName(m.author_id)}
                </span>
              )}
              {m.body}
            </span>
          </div>
        ))}
        {!visible.length && (
          <p className="text-center text-sm opacity-50">
            Nadie ha escrito en #{channel} todavía.
          </p>
        )}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={send} className="flex gap-2">
        <input
          placeholder={`Mensaje a #${channel}`}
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
    </section>
  );
}
