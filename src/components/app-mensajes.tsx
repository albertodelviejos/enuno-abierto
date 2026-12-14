"use client";

import { useState } from "react";
import type { ChatThread, ChatThreadMessage } from "@/lib/types";
import { ThreadChat } from "@/components/thread-chat";
import { MessageSquare, Users } from "lucide-react";

// CHT2-02 lado cliente: chat con el coach + grupos de sus programas
export function AppMensajes({
  threads,
  directId,
  messages,
  names,
  myId,
}: {
  threads: ChatThread[];
  directId: string;
  messages: ChatThreadMessage[];
  names: Record<string, string>;
  myId: string;
}) {
  const [selected, setSelected] = useState(directId);

  const label = (t: ChatThread) =>
    t.kind === "directo" ? "Tu coach" : t.title || "Grupo";
  const ordered = [
    ...threads.filter((t) => t.id === directId),
    ...threads.filter((t) => t.id !== directId),
  ];

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Mensajes</h1>
      {ordered.length > 1 && (
        <div className="flex flex-wrap gap-1.5 text-sm">
          {ordered.map((t) => (
            <button
              key={t.id}
              onClick={() => setSelected(t.id)}
              className={`rounded-full px-3 py-1 ${
                selected === t.id
                  ? "bg-action text-action-ink"
                  : "border border-border opacity-70"
              }`}
            >
              {t.kind === "directo" ? <MessageSquare className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> : <Users className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />} {label(t)}
            </button>
          ))}
        </div>
      )}
      <ThreadChat
        key={selected}
        threadId={selected}
        myId={myId}
        initial={messages.filter((m) => m.thread_id === selected)}
        names={names}
        placeholder={
          ordered.find((t) => t.id === selected)?.kind === "grupo"
            ? "Escribe al grupo…"
            : "Escríbele a tu coach…"
        }
        heightClass="h-[55vh]"
      />
    </div>
  );
}
