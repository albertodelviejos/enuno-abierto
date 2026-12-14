import { adminClient } from "@/lib/supabase/admin";
import { localDate } from "@/lib/dates";
import { sendPushToUsers } from "@/lib/push";
import { mapPool } from "@/lib/pool";
import type { NextRequest } from "next/server";
import { isCronRequest } from "@/lib/cron";
import { cronResponse } from "@/lib/cron-response";
import type { ProgramMessage } from "@/lib/types";

// CHT2-05: entrega de mensajes programados por fase de programa. Diario:
// para cada asignación activa calcula su semana/día en curso (misma lógica
// que assign_program/my_week_messages; el día es el de Madrid, que a la hora
// del cron coincide con el de UTC que usan esas funciones) y
// materializa los program_messages que tocan como mensaje 1:1 en el hilo
// del cliente. program_message_sends hace la entrega idempotente.
// Diario a las 07:00 UTC ("0 7 * * *", en vercel.json).
//
// Las lecturas van en bloque (una consulta por tabla con `in`, no una por asignación).
// Las escrituras siguen siendo una por mensaje y en el mismo orden (el mensaje y luego su
// registro en program_message_sends): juntarlas en un insert de muchas filas haría que una
// fila mala tumbase todas. Lo que cambia es que los clientes van en paralelo (PARALLEL a
// la vez); los mensajes de un mismo cliente siguen en serie, así llegan en orden al hilo.

export const maxDuration = 300;

const PARALLEL = 8;

const DAY = 86_400_000;

const isoDow = (d: Date) => ((d.getUTCDay() + 6) % 7) + 1;

// semana ISO (equivale a extract(week) de Postgres, usado por assign_program)
function isoWeek(d: Date): number {
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7) + 3);
  const firstThursday = date.getTime();
  date.setUTCMonth(0, 1);
  if (date.getUTCDay() !== 4) {
    date.setUTCMonth(0, 1 + ((4 - date.getUTCDay()) + 7) % 7);
  }
  return 1 + Math.round((firstThursday - date.getTime()) / (7 * DAY));
}

// semana en curso de una asignación (1-based); null si aún no ha empezado
function currentWeek(
  startDate: string,
  today: Date,
  rolling: boolean,
  weeks: number
): number | null {
  const start = new Date(`${startDate}T00:00:00Z`);
  let monday = new Date(start.getTime() - (isoDow(start) - 1) * DAY);
  if (isoDow(start) > 5) monday = new Date(monday.getTime() + 7 * DAY);
  if (rolling && weeks > 0) {
    monday = new Date(monday.getTime() - ((isoWeek(monday) - 1) % weeks) * 7 * DAY);
  }
  const days = Math.floor((today.getTime() - monday.getTime()) / DAY);
  if (days < 0) return null;
  let week = Math.floor(days / 7) + 1;
  if (rolling && weeks > 0) week = ((week - 1) % weeks) + 1;
  else if (weeks > 0 && week > weeks) return null; // programa terminado
  return week;
}

export async function GET(request: NextRequest) {
  if (!isCronRequest(request)) {
    return cronResponse("mensajes", { error: "auth" }, 401);
  }
  const admin = adminClient();
  const now = new Date();
  const today = new Date(`${localDate(now)}T00:00:00Z`);

  // Cualquier consulta que falle es un 500: antes acababa en 200 con «0 enviados», que
  // es lo mismo que un día sin mensajes y nadie lo distinguía.
  const fail = (step: string, message: string) =>
    cronResponse("mensajes", { error: message, step }, 500);

  const { data: assignments, error: assignmentsError } = await admin
    .from("client_programs")
    .select(
      "id, account_id, client_id, program_id, start_date, clients!inner(status, coach_id, user_id), programs!inner(weeks, rolling)"
    )
    .eq("active", true)
    .eq("clients.status", "activo");
  if (assignmentsError) return fail("client_programs", assignmentsError.message);

  const rows = assignments ?? [];
  if (!rows.length) return cronResponse("mensajes", { sent: 0 });

  const { data: messages, error: messagesError } = await admin
    .from("program_messages")
    .select("*")
    .in("program_id", [...new Set(rows.map((r) => r.program_id))])
    .eq("weekday", isoDow(today));
  if (messagesError) return fail("program_messages", messagesError.message);
  const msgs = messages ?? [];
  if (!msgs.length) return cronResponse("mensajes", { sent: 0 });

  // pares (mensaje, asignación) que tocan hoy
  const due: { msg: ProgramMessage; row: (typeof rows)[number] }[] = [];
  for (const row of rows) {
    const week = currentWeek(
      row.start_date,
      today,
      row.programs.rolling,
      row.programs.weeks
    );
    if (week === null) continue;
    for (const msg of msgs) {
      if (msg.program_id === row.program_id && msg.week === week) {
        due.push({ msg, row });
      }
    }
  }
  if (!due.length) return cronResponse("mensajes", { sent: 0 });

  // idempotencia: descarta lo ya entregado a cada asignación. Si esta lectura falla no se
  // puede saber qué está enviado: mejor no mandar nada que mandarlo dos veces.
  const { data: sends, error: sendsError } = await admin
    .from("program_message_sends")
    .select("program_message_id, assignment_id")
    .in("program_message_id", [...new Set(due.map((d) => d.msg.id))]);
  if (sendsError) return fail("program_message_sends", sendsError.message);
  const already = new Set(
    (sends ?? []).map((s) => `${s.program_message_id}:${s.assignment_id}`)
  );
  const pending = due.filter((d) => !already.has(`${d.msg.id}:${d.row.id}`));
  if (!pending.length) return cronResponse("mensajes", { sent: 0 });

  // Con service role no hay sesión: el trigger no puede deducir el negocio y
  // account_id es NOT NULL. Cada escritura lleva el de la asignación.
  const accountOfClient = new Map(pending.map((d) => [d.row.client_id, d.row.account_id]));

  // hilo directo de cada cliente (creándolo si falta)
  const clientIds = [...new Set(pending.map((d) => d.row.client_id))];
  const { data: threadRows, error: threadsError } = await admin
    .from("chat_threads")
    .select("id, client_id")
    .in("client_id", clientIds);
  if (threadsError) return fail("chat_threads", threadsError.message);
  const threadOf = new Map<string, string>();
  for (const t of threadRows ?? []) if (t.client_id) threadOf.set(t.client_id, t.id);
  const missing = [...accountOfClient].filter(([clientId]) => !threadOf.has(clientId));
  await mapPool(missing, PARALLEL, async ([clientId, accountId]) => {
    const { data: created, error: createError } = await admin
      .from("chat_threads")
      .insert({ kind: "directo", client_id: clientId, account_id: accountId })
      .select("id")
      .single();
    // Sin hilo, los mensajes de este cliente cuentan abajo como fallidos (500).
    if (createError) console.error("chat_threads insert", createError.message);
    else threadOf.set(clientId, created.id);
  });

  // autor: el coach del cliente; si no tiene, el primer admin DE SU NEGOCIO (antes
  // era el primer admin de toda la plataforma)
  const { data: admins, error: adminsError } = await admin
    .from("profiles")
    .select("id, account_id")
    .eq("role", "admin")
    .in("account_id", [...new Set(pending.map((d) => d.row.account_id))])
    .order("created_at");
  if (adminsError) return fail("profiles", adminsError.message);
  const fallbackOf = new Map<string, string>();
  for (const a of admins ?? []) {
    if (a.account_id && !fallbackOf.has(a.account_id)) fallbackOf.set(a.account_id, a.id);
  }

  // Un mensaje: al hilo, su registro y el push. true si quedó entregado Y registrado.
  const deliver = async ({ msg, row }: (typeof pending)[number]): Promise<boolean> => {
    const threadId = threadOf.get(row.client_id);
    const author = row.clients.coach_id ?? fallbackOf.get(row.account_id);
    // Sin hilo (no se pudo crear) o sin autor (cliente sin coach en un negocio sin
    // admin) el mensaje no sale: es un fallo, no «nada que enviar».
    if (!threadId || !author) return false;
    const { error } = await admin.from("chat_thread_messages").insert({
      account_id: row.account_id,
      thread_id: threadId,
      author_id: author,
      body: msg.body,
    });
    if (error) return false;
    // Si no queda registrado el envío, mañana se repetiría el mensaje: se cuenta
    // como no enviado para que el fallo se vea en la respuesta del cron.
    const { error: sendError } = await admin.from("program_message_sends").insert({
      account_id: row.account_id,
      program_message_id: msg.id,
      assignment_id: row.id,
    });
    if (sendError) return false;
    // CHT2-06: web push además del mensaje en el hilo (no-op sin claves VAPID). Best
    // effort: si falla, el mensaje ya está en el hilo.
    if (row.clients.user_id) {
      await sendPushToUsers([row.clients.user_id], {
        title: "Mensaje de tu coach",
        body: msg.body.slice(0, 140),
        url: "/app/mensajes",
        tag: `hilo-${threadId}`,
      }).catch((err) => console.error("mensajes: push", err instanceof Error ? err.message : err));
    }
    return true;
  };

  // los mensajes de cada cliente, en el orden en que se calcularon
  const perClient = new Map<string, typeof pending>();
  for (const d of pending) {
    const list = perClient.get(d.row.client_id) ?? [];
    list.push(d);
    perClient.set(d.row.client_id, list);
  }

  let sent = 0;
  let failed = 0;
  await mapPool([...perClient.values()], PARALLEL, async (items) => {
    for (const item of items) {
      if (await deliver(item)) sent++;
      else failed++;
    }
  });

  return cronResponse("mensajes", { due: due.length, sent, failed }, failed ? 500 : 200);
}
