"use client";

import { createClient } from "@/lib/supabase/client";
import { mutate } from "@/lib/supabase/must";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import type { Notification } from "@/lib/types";

async function loadUnread() {
  const supabase = createClient();
  const { data } = await supabase
    .from("notifications")
    .select("*")
    .is("read_at", null)
    .order("created_at", { ascending: false })
    .limit(20);
  return data ?? [];
}

export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[]>([]);

  // El estado se fija en el callback de la consulta, no en el cuerpo del efecto. Si el
  // componente se desmonta antes de que llegue la respuesta, se descarta.
  useEffect(() => {
    let active = true;
    loadUnread().then((rows) => {
      if (active) setItems(rows);
    });
    return () => {
      active = false;
    };
  }, []);

  async function markRead(id: number) {
    const supabase = createClient();
    // si no se marca, se queda en la lista: es la forma de ver que no ha ido
    const { error } = await mutate(
      supabase
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("id", id)
    );
    if (error) return;
    setItems((prev) => prev.filter((n) => n.id !== id));
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        title="Notificaciones"
        aria-label="Notificaciones"
        className="relative flex h-9 w-9 items-center justify-center rounded-button text-foreground/70 transition-colors hover:bg-hovered hover:text-foreground"
      >
        <Bell className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        {items.length > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] rounded-full bg-danger-wash border border-danger/30 px-1 text-center text-[10px] font-semibold leading-4 text-danger-ink">
            {items.length}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-1 w-80 rounded-xl border border-border  bg-background shadow-overlay z-50 max-h-96 overflow-auto">
          {items.length === 0 && (
            <p className="p-4 text-sm opacity-60">Sin notificaciones nuevas</p>
          )}
          {items.map((n) => (
            <div
              key={n.id}
              className="flex items-start gap-2 border-b border-border  p-3 text-sm"
            >
              <div className="flex-1 min-w-0">
                {n.link ? (
                  <Link
                    href={n.link}
                    className="font-medium hover:underline"
                    onClick={() => markRead(n.id)}
                  >
                    {n.title}
                  </Link>
                ) : (
                  <span className="font-medium">{n.title}</span>
                )}
                {n.body && <p className="opacity-60 truncate">{n.body}</p>}
              </div>
              <button
                onClick={() => markRead(n.id)}
                title="Marcar como leída"
                className="opacity-40 hover:opacity-100"
              >
                ✓
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
