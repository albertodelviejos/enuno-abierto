import { adminClient } from "@/lib/supabase/admin";
import { NextResponse, type NextRequest } from "next/server";
import type { FormField } from "@/lib/types";
import { isRecord, isUuid, readJsonObject } from "@/lib/validate";

// Envío público de un formulario pedido por link (/f/<token>). Valida el
// token, sanea las respuestas contra los campos del formulario y marca la
// petición como enviada.
export async function POST(request: NextRequest) {
  const body = await readJsonObject(request);
  const requestId = body?.request_id;
  const rawAnswers = body?.answers;
  if (!isUuid(requestId) || !isRecord(rawAnswers)) {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }

  const admin = adminClient();
  const { data: req, error: reqError } = await admin
    .from("form_requests")
    .select("id, form_id, account_id, submitted_at")
    .eq("id", requestId)
    .maybeSingle();
  if (reqError) return NextResponse.json({ error: "db" }, { status: 500 });
  if (!req) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (req.submitted_at) {
    return NextResponse.json({ error: "already_submitted" }, { status: 409 });
  }

  // el formulario, del mismo negocio que la petición
  const { data: form, error: formError } = await admin
    .from("forms")
    .select("fields")
    .eq("id", req.form_id)
    .eq("account_id", req.account_id)
    .maybeSingle();
  if (formError) return NextResponse.json({ error: "db" }, { status: 500 });
  if (!form) return NextResponse.json({ error: "not_found" }, { status: 404 });

  // solo claves definidas en el formulario, como texto y con tope de tamaño
  const answers: Record<string, string> = {};
  for (const field of (form.fields as FormField[]) ?? []) {
    const v = rawAnswers[field.key];
    if (v != null && v !== "") answers[field.key] = String(v).slice(0, 4000);
    if (field.required && !answers[field.key]) {
      return NextResponse.json({ error: "missing_required" }, { status: 400 });
    }
  }

  // Respuesta + submitted_at en una transacción, con el account de la petición: el
  // service role no tiene sesión y el trigger no podía sellarlo (500 en todo envío).
  const { data: result, error } = await admin.rpc("submit_form_request", {
    p_request: req.id,
    p_answers: answers,
  });
  if (error) {
    console.error("formularios/submit", error.message);
    return NextResponse.json({ error: "db" }, { status: 500 });
  }
  switch (result) {
    case "ok":
      return NextResponse.json({ ok: true });
    case "already_submitted":
      return NextResponse.json({ error: "already_submitted" }, { status: 409 });
    case "not_found":
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    default:
      return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
}
