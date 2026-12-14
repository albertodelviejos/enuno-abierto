import { createClient } from "@/lib/supabase/server";
import { getMyClientId, getSessionUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ClientCommunity } from "@/components/client-community";

export default async function MiComunidadPage() {
  // Sin ficha de cliente también se abre (sin el chat con el coach): la página lo
  // contempla a propósito, así que aquí no va requireClient().
  const [user, clientId] = await Promise.all([getSessionUser(), getMyClientId()]);
  if (!user) redirect("/app/login");
  const supabase = await createClient();
  const [{ data: posts }, { data: courses }, { data: lessons }, { data: chat }] =
    await Promise.all([
      supabase
        .from("community_posts")
        .select("*")
        .order("pinned", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(50),
      supabase.from("courses").select("*").order("position"),
      supabase.from("course_lessons").select("*").order("position"),
      clientId
        ? supabase
            .from("chat_messages")
            .select("*")
            .eq("channel", `cliente:${clientId}`)
            .order("created_at")
            .limit(100)
        : Promise.resolve({ data: [] }),
    ]);

  return (
    <ClientCommunity
      posts={posts ?? []}
      courses={courses ?? []}
      lessons={lessons ?? []}
      chat={chat ?? []}
      chatChannel={clientId ? `cliente:${clientId}` : null}
      myId={user.id}
    />
  );
}
