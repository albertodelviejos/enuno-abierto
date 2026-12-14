import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { sendPushToUsers } from "@/lib/push";
import { isInt, readJsonObject } from "@/lib/validate";
import { NextResponse } from "next/server";

const dbError = () => NextResponse.json({ error: "db" }, { status: 500 });

// Cuánto puede tardar el navegador en pedir el aviso tras insertar el mensaje. Pasado
// ese margen ya no es «el aviso de un mensaje recién enviado» sino reenviar avisos
// viejos. Y un poco de margen hacia el futuro, por la diferencia de reloj con la base.
const MAX_MESSAGE_AGE_MS = 2 * 60_000;
const CLOCK_SKEW_MS = 30_000;

// CHT2-06: el remitente de un mensaje de chat llama aquí (fire-and-forget) tras
// insertarlo, para avisar por web push a los CLIENTES del hilo (el equipo ya tiene la
// campanita in-app).
//
// Recibe el id del mensaje y no su texto (P3 de la auditoría de diciembre de 2026):
// antes cualquiera con acceso a un hilo mandaba el texto que quisiera a todos sus
// clientes, sin dejar mensaje y sin límite. Ahora solo se avisa de un mensaje que
// existe, que escribió quien llama, en un hilo al que pertenece y hace menos de dos
// minutos; y el texto es el guardado en la base. La lectura del mensaje va con la
// sesión del remitente (la RLS de chat_thread_messages ya exige can_access_thread);
// el adminClient solo se usa después para resolver destinos.
export async function POST(request: Request) {
  const raw = await readJsonObject(request);
  const messageId = raw?.message_id;
  // chat_thread_messages.id es bigint identity
  if (!isInt(messageId, 1, Number.MAX_SAFE_INTEGER)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "auth" }, { status: 401 });
  }

  const { data: message, error: messageError } = await supabase
    .from("chat_thread_messages")
    .select("thread_id, author_id, body, created_at")
    .eq("id", messageId)
    .maybeSingle();
  if (messageError) return dbError();
  // no existe o no es de un hilo suyo: lo mismo para no revelar cuál
  if (!message) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (message.author_id !== user.id) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const age = Date.now() - new Date(message.created_at).getTime();
  if (!(age <= MAX_MESSAGE_AGE_MS && age >= -CLOCK_SKEW_MS)) {
    return NextResponse.json({ error: "stale" }, { status: 409 });
  }

  const threadId = message.thread_id;
  const { data: allowed, error: allowedError } = await supabase.rpc("can_access_thread", {
    p_thread: threadId,
  });
  if (allowedError) return dbError();
  if (!allowed) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const admin = adminClient();
  const { data: thread, error: threadError } = await admin
    .from("chat_threads")
    .select("kind, client_id, program_id, title")
    .eq("id", threadId)
    .maybeSingle();
  if (threadError) return dbError();
  if (!thread) return NextResponse.json({ sent: 0 });

  // destinatarios: clientes del hilo con cuenta, menos el autor
  // Un hilo directo es de un cliente y uno de grupo, de un programa; sin eso no hay a
  // quién avisar (antes el .eq con null fallaba en la base y se tragaba igual).
  let userIds: string[] = [];
  if (thread.kind === "directo" && thread.client_id) {
    const { data: c, error } = await admin
      .from("clients")
      .select("user_id")
      .eq("id", thread.client_id)
      .is("archived_at", null)
      .maybeSingle();
    if (error) return dbError();
    if (c?.user_id) userIds = [c.user_id];
  } else if (thread.kind === "grupo" && thread.program_id) {
    const { data: members, error } = await admin
      .from("client_programs")
      .select("clients!inner(user_id)")
      .eq("program_id", thread.program_id)
      .eq("active", true)
      .is("clients.archived_at", null);
    if (error) return dbError();
    userIds = members
      .map((m) => m.clients.user_id)
      .filter((id): id is string => Boolean(id));
  }
  userIds = userIds.filter((id) => id !== user.id);
  if (!userIds.length) return NextResponse.json({ sent: 0 });

  // nombre del autor: perfil de equipo o ficha de cliente (si falla, «Tu coach»)
  const [{ data: profile }, { data: authorClient }] = await Promise.all([
    admin.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    admin.from("clients").select("full_name").eq("user_id", user.id).maybeSingle(),
  ]);
  const author = profile?.full_name ?? authorClient?.full_name ?? "Tu coach";
  const title =
    thread.kind === "grupo" && thread.title ? `${author} · ${thread.title}` : author;

  const sent = await sendPushToUsers(userIds, {
    title,
    body: (message.body || "📎 Nuevo adjunto").slice(0, 140),
    url: "/app/mensajes",
    tag: `hilo-${threadId}`,
  });
  return NextResponse.json({ sent });
}
