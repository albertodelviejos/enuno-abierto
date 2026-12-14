import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import type {
  ChatBroadcast,
  ChatThreadMessage,
  Program,
} from "@/lib/types";
import { MensajesInbox } from "@/components/mensajes-inbox";
import { isUuid } from "@/lib/validate";


// CHT2-02: bandeja de mensajes del panel — chats 1:1 con clientes, grupos
// por programa, difusiones a segmentos y mensajes programados.
// Deep-link: /mensajes?cliente=<id> abre (o crea) el chat de ese cliente.
export default async function MensajesPage({
  searchParams,
}: {
  searchParams: Promise<{ cliente?: string }>;
}) {
  const { cliente } = await searchParams;
  const { user, role } = await requireStaff();
  const supabase = await createClient();

  let preselected: string | null = null;
  if (isUuid(cliente)) {
    // solo preselecciona el hilo: si falla se abre la bandeja sin él, y queda en el log
    const { data, error } = await supabase.rpc("direct_thread", { p_client: cliente });
    if (error) console.error("direct_thread", error.message);
    preselected = data ?? null;
  }

  const [
    { data: threads },
    { data: unread },
    { data: clients },
    { data: programs },
    { data: plans },
    { data: team },
    { data: programMessages },
    { data: broadcasts },
  ] = await Promise.all([
    supabase.from("chat_threads").select("*").order("created_at"),
    supabase.rpc("my_unread_by_thread"),
    supabase
      .from("clients")
      .select("id, full_name, user_id, status")
      .is("archived_at", null)
      .order("full_name"),
    supabase.from("programs").select("*").order("name"),
    supabase.from("plans").select("*").order("name"),
    supabase.from("profiles").select("*"),
    supabase
      .from("program_messages")
      .select("*")
      .order("week")
      .order("weekday"),
    supabase
      .from("chat_broadcasts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const threadIds = (threads ?? []).map((t) => t.id);
  const { data: recent } = threadIds.length
    ? await supabase
        .from("chat_thread_messages")
        .select("*")
        .in("thread_id", threadIds)
        .order("created_at", { ascending: false })
        .limit(400)
    : { data: [] };

  // nombres por user_id: equipo + clientes con cuenta
  const names: Record<string, string> = {};
  for (const p of team ?? []) {
    names[p.id] = p.full_name.split(" ")[0] || "Equipo";
  }
  for (const c of clients ??
    []) {
    if (c.user_id) names[c.user_id] = c.full_name.split(" ")[0];
  }

  const unreadMap: Record<string, number> = {};
  for (const u of unread ?? []) {
    unreadMap[u.thread_id] = Number(u.unread);
  }

  return (
    <MensajesInbox
      threads={threads ?? []}
      recent={((recent as ChatThreadMessage[]) ?? []).slice().reverse()}
      unread={unreadMap}
      clients={clients ?? []}
      programs={(programs as Program[]) ?? []}
      plans={plans ?? []}
      names={names}
      programMessages={programMessages ?? []}
      broadcasts={(broadcasts as ChatBroadcast[]) ?? []}
      myId={user.id}
      isAdmin={role === "admin"}
      preselected={preselected}
    />
  );
}
