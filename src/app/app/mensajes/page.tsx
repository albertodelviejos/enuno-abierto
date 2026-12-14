import { createClient } from "@/lib/supabase/server";
import { requireClient } from "@/lib/auth";
import { must } from "@/lib/supabase/must";
import type { ChatThreadMessage } from "@/lib/types";
import { AppMensajes } from "@/components/app-mensajes";
import { LogoutButton } from "@/components/logout-button";
import { CircleHelp } from "lucide-react";


// CHT2-02: mensajes del cliente — chat directo con su coach y grupos de
// los programas que tiene asignados.
export default async function AppMensajesPage() {
  // sin ficha de cliente en el negocio activo, a /app, que lo explica
  const { user } = await requireClient();
  const supabase = await createClient();

  // Crea el hilo directo si aún no existe (es del propio cliente)
  const directId = must(await supabase.rpc("my_direct_thread"), "my_direct_thread");

  if (!directId) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-center">
        <p className="text-4xl"><CircleHelp className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /></p>
        <p className="font-medium">Tu email no está dado de alta como cliente</p>
        <p className="text-sm opacity-60">
          Pide a tu coach que compruebe el email de tu ficha y vuelve a entrar.
        </p>
        <LogoutButton />
      </div>
    );
  }

  const { data: threadRows } = await supabase
    .from("chat_threads")
    .select("*")
    .order("created_at");
  const threads = threadRows ?? [];

  const [{ data: messages }, memberRows] = await Promise.all([
    supabase
      .from("chat_thread_messages")
      .select("*")
      .in("thread_id", threads.map((t) => t.id))
      .order("created_at")
      .limit(500),
    Promise.all(
      threads.map((t) =>
        supabase.rpc("thread_member_names", { p_thread: t.id })
      )
    ),
  ]);

  const names: Record<string, string> = {};
  for (const { data } of memberRows) {
    for (const m of data ?? []) {
      names[m.user_id] = m.name.split(" ")[0];
    }
  }

  return (
    <AppMensajes
      threads={threads}
      directId={directId}
      messages={(messages as ChatThreadMessage[]) ?? []}
      names={names}
      myId={user.id}
    />
  );
}
