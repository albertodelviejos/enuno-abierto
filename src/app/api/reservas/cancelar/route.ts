import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/resend";
import { sessionCancelledEmail, waitlistPromotedEmail } from "@/lib/emails";
import { accountUrlById } from "@/lib/account-url-server";
import { isUuid, readJsonObject } from "@/lib/validate";
import { NextResponse } from "next/server";

// RSV-03: cancelaciones pasan por aquí (y no por RPC directa desde el
// navegador) porque tras promocionar al primero de la lista de espera hay
// que avisarle por email, y eso requiere servidor. La autorización la
// aplican las RPCs con la sesión del usuario; el adminClient solo se usa
// después para leer los datos del email.
export async function POST(request: Request) {
  const body = await readJsonObject(request);
  const bookingId = body?.booking_id;
  const sessionId = body?.session_id;
  if (!isUuid(bookingId) && !isUuid(sessionId)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const supabase = await createClient();

  // cancelar una plaza: puede promocionar al primero de la lista de espera
  if (isUuid(bookingId)) {
    const { data: promoted, error } = await supabase.rpc(
      "cancel_group_booking",
      { p_booking: bookingId }
    );
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (promoted) {
      const admin = adminClient();
      // la cancelación ya está hecha: si falla la lectura solo se pierde el aviso, y se dice en el log
      const { data, error: promotedError } = await admin
        .from("session_bookings")
        .select(
          "clients!inner(full_name, email), group_sessions!inner(account_id, title, starts_at, kind, location, meet_link)"
        )
        .eq("id", promoted)
        .maybeSingle();
      if (promotedError) {
        console.error("reservas/cancelar: aviso de plaza sin enviar", promotedError.message);
      }
      const c = data?.clients;
      const s = data?.group_sessions;
      if (c?.email && s) {
        // el enlace va al host del negocio de la sesión, no a uno fijo
        const { subject, html } = waitlistPromotedEmail({
          fullName: c.full_name,
          session: s,
          url: await accountUrlById(s.account_id, "/app/reservas"),
        });
        await sendEmail(c.email, subject, html);
      }
    }
    return NextResponse.json({ promoted: Boolean(promoted) });
  }

  // cancelar la sesión completa: avisa a todos los reservados
  if (!isUuid(sessionId)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const { data: affected, error } = await supabase.rpc("cancel_group_session", {
    p_session: sessionId,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  // los avisos salen igual sin título ni hora: solo queda constancia del fallo
  const { data: session, error: sessionError } = await adminClient()
    .from("group_sessions")
    .select("account_id, title, starts_at")
    .eq("id", sessionId)
    .maybeSingle();
  if (sessionError) console.error("reservas/cancelar: sesión", sessionError.message);
  const reservasUrl = await accountUrlById(session?.account_id, "/app/reservas");
  let notified = 0;
  for (const c of (affected as { email: string; name: string }[]) ?? []) {
    if (!c.email) continue;
    const { subject, html } = sessionCancelledEmail({
      name: c.name,
      session,
      url: reservasUrl,
    });
    const ok = await sendEmail(c.email, subject, html);
    if (ok) notified++;
  }
  return NextResponse.json({ notified });
}
