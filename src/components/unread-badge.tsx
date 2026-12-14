"use client";

import { createClient } from "@/lib/supabase/client";
import { useEffect, useState } from "react";

// CHT2: contador de mensajes sin leer (badge de la nav). Se recalcula al
// llegar cualquier mensaje nuevo por Realtime (RLS filtra lo que no es mío).
export function UnreadBadge() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    const supabase = createClient();
    const load = async () => {
      const { data } = await supabase.rpc("my_unread_messages");
      setCount(Number(data) || 0);
    };
    load();
    const sub = supabase
      .channel("unread-badge")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "chat_thread_messages" },
        load
      )
      .subscribe();
    return () => {
      supabase.removeChannel(sub);
    };
  }, []);

  if (!count) return null;
  return (
    <span className="ml-1.5 inline-block rounded-full bg-danger-wash border border-danger/30 px-1.5 text-[10px] font-medium text-danger-ink align-middle">
      {count > 99 ? "99+" : count}
    </span>
  );
}
