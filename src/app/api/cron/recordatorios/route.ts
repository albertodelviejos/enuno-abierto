import { adminClient } from "@/lib/supabase/admin";
import { localToday } from "@/lib/dates";
import { chunk, isPlausibleEmail, sendEmailBatch } from "@/lib/email-batch";
import type { NextRequest } from "next/server";
import { isCronRequest } from "@/lib/cron";
import { cronResponse } from "@/lib/cron-response";
import { originLookup } from "@/lib/account-url";
import { emailSubject, escapeHtml } from "@/lib/escape-html";

// Recordatorio diario (APP-10): email a cada cliente activo con sesiones
// pendientes hoy. Lo dispara el cron de Vercel a las 05:00 UTC
// (7:00 en verano, 6:00 en invierno — ponytail: sin DST hasta que moleste).
//
// Sin duplicados (auditoría A10). Por cada lote de hasta 100 clientes:
//   1. reclama la marca del día en reminder_sends (insert … on conflict do nothing
//      returning): solo vuelven los clientes que aún no la tenían;
//   2. manda SOLO a esos, en una petición a la API batch de Resend;
//   3. si el envío falla, borra esas marcas para que el siguiente pase lo reintente.
// Relanzar el cron el mismo día solo manda lo que quedó pendiente. Dos pasadas a la vez se
// reparten los clientes: el índice único decide quién se queda cada uno.
//
// Lo que puede salir mal y cómo queda:
//   · no se puede reclamar (base caída): ese lote no se manda y la pasada acaba en 500;
//   · Resend rechaza el lote o no responde: se deshacen las marcas, 500, y relanzar lo
//     reintenta. Si Resend sí lo había aceptado (respuesta perdida), relanzar duplica:
//     es el único caso;
//   · no se puede deshacer la marca: ese cliente se queda sin recordatorio hoy (se ve en
//     unmark_failed). Mejor eso que mandarlo dos veces;
//   · la función muere entre reclamar y enviar: ese lote (≤ 100) se queda sin
//     recordatorio hoy. Los lotes siguientes no se habían reclamado y salen al relanzar.

// Lotes en serie, con tiempo de sobra: cada lote son dos viajes (Supabase y Resend).
export const maxDuration = 300;

const KIND = "sesiones_del_dia";
// PostgREST corta cada respuesta en max_rows (1000) sin avisar. Las sesiones se leen por
// páginas, en orden de id, hasta una vacía: así no depende de cuánto valga max_rows.
const PAGE = 1000;

// La plantilla del correo. Nombre y títulos los escribe el coach o el cliente: van
// escapados (P3), y el enlace lleva al host del negocio, no a enuno.vercel.app (A9).
function reminderEmail(name: string, titles: string[], origin: string) {
  const first = name.split(" ")[0];
  return {
    subject: emailSubject(`${first}, hoy toca entrenar 💪`),
    html: `<p>Hola ${escapeHtml(first)},</p>
<p>Esto es lo que tienes hoy:</p>
<ul>${titles.map((t) => `<li><b>${escapeHtml(t)}</b></li>`).join("")}</ul>
<p><a href="${escapeHtml(`${origin}/app`)}">Abrir mi plan</a></p>
<p style="color:#888;font-size:12px">Puedes desactivar este recordatorio desde tu perfil en la app.</p>`,
  };
}

export async function GET(request: NextRequest) {
  if (!isCronRequest(request)) {
    return cronResponse("recordatorios", { error: "auth" }, 401);
  }
  const admin = adminClient();
  const today = localToday();

  // Descongelar: clientes pausados cuya fecha de fin ya pasó vuelven a activo.
  // Los archivados no: resucitarlos a 'activo' los devolvería a los KPIs. Este
  // cliente es de service role, así que la RLS no filtra por nosotros.
  // Si falla, los recordatorios se mandan igual, pero la pasada acaba en 500.
  const { error: thawError } = await admin
    .from("clients")
    .update({ status: "activo", paused_until: null })
    .eq("status", "pausado")
    .lte("paused_until", today)
    .is("archived_at", null);

  if (!process.env.RESEND_API_KEY) {
    return cronResponse("recordatorios", { error: "no_resend_key" }, 503);
  }
  const sessionsPage = (after: string | null) => {
    const q = admin
      .from("client_sessions")
      .select("id, title, clients!inner(id, account_id, full_name, email, status, daily_reminder)")
      .eq("date", today)
      .eq("status", "pendiente")
      .eq("clients.status", "activo")
      .eq("clients.daily_reminder", true)
      .is("clients.archived_at", null);
    return (after ? q.gt("id", after) : q).order("id").limit(PAGE);
  };
  const sessions: NonNullable<Awaited<ReturnType<typeof sessionsPage>>["data"]> = [];
  for (let after: string | null = null; ; ) {
    const { data, error } = await sessionsPage(after);
    if (error) {
      return cronResponse("recordatorios", { error: error.message }, 500);
    }
    if (!data.length) break;
    sessions.push(...data);
    after = data[data.length - 1].id;
  }

  // agrupar sesiones por cliente
  const byClient = new Map<
    string,
    { accountId: string; name: string; email: string; titles: string[] }
  >();
  for (const s of sessions) {
    const p = s.clients;
    if (!p?.email) continue;
    const entry = byClient.get(p.id) ?? {
      accountId: p.account_id,
      name: p.full_name,
      email: p.email,
      titles: [],
    };
    entry.titles.push(s.title);
    byClient.set(p.id, entry);
  }

  // Un email imposible haría que Resend rechazase el lote entero: se queda fuera y se cuenta.
  const candidates = [...byClient].filter(([, c]) => isPlausibleEmail(c.email));
  const invalidEmail = byClient.size - candidates.length;

  // Host de cada negocio para el enlace del correo. Si no se puede leer, el enlace cae a
  // enuno.app y el recordatorio sale igual: no merece un 500 ni dejar a nadie sin aviso.
  let originOf = originLookup(null);
  const accountIds = [...new Set(candidates.map(([, c]) => c.accountId))];
  if (accountIds.length) {
    const { data: hosts, error: hostsError } = await admin
      .from("accounts")
      .select("id, slug, custom_domain")
      .in("id", accountIds);
    if (hostsError) console.error("recordatorios: negocios sin leer", hostsError.message);
    originOf = originLookup(hosts);
  }

  let sent = 0;
  let failed = 0;
  let alreadySent = 0;
  let unmarkFailed = 0;
  const errors = new Set<string>();

  for (const group of chunk(candidates)) {
    // 1. reclamar
    const { data: claimed, error: claimError } = await admin
      .from("reminder_sends")
      .upsert(
        group.map(([clientId, c]) => ({
          // service role: sin sesión, el trigger no sabe el negocio; va el del cliente
          account_id: c.accountId,
          client_id: clientId,
          kind: KIND,
          day: today,
        })),
        { onConflict: "client_id,kind,day", ignoreDuplicates: true }
      )
      .select("id, client_id");
    if (claimError) {
      // sin marca no se sabe a quién ya se le mandó: no se manda a nadie de este lote
      failed += group.length;
      errors.add(`reclamar: ${claimError.message}`);
      continue;
    }
    const markOf = new Map((claimed ?? []).map((r) => [r.client_id, r.id]));
    alreadySent += group.length - markOf.size;
    const mine = group.filter(([clientId]) => markOf.has(clientId));
    if (!mine.length) continue;

    // 2. enviar
    const result = await sendEmailBatch(
      mine.map(([, c]) => ({ to: c.email, ...reminderEmail(c.name, c.titles, originOf(c.accountId)) }))
    );
    if (result.ok) {
      sent += mine.length;
      continue;
    }

    // 3. deshacer
    failed += mine.length;
    errors.add(`resend ${result.status ?? "sin respuesta"}: ${result.error}`);
    const { error: unmarkError } = await admin
      .from("reminder_sends")
      .delete()
      .in("id", [...markOf.values()]);
    if (unmarkError) {
      unmarkFailed += mine.length;
      errors.add(`deshacer marcas: ${unmarkError.message}`);
    }
  }

  // 500 si algo falló, para que se vea en Vercel. Relanzar el cron solo manda lo pendiente.
  return cronResponse(
    "recordatorios",
    {
      clients: byClient.size,
      sent,
      failed,
      already_sent: alreadySent,
      ...(invalidEmail ? { invalid_email: invalidEmail } : {}),
      ...(unmarkFailed ? { unmark_failed: unmarkFailed } : {}),
      ...(errors.size ? { errors: [...errors].slice(0, 5) } : {}),
      ...(thawError ? { thaw_error: thawError.message } : {}),
    },
    failed || thawError ? 500 : 200
  );
}
