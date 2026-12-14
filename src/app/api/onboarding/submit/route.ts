import { adminClient } from "@/lib/supabase/admin";
import { NextResponse, type NextRequest } from "next/server";
import { cargarEnlace } from "@/app/onboarding/enlace";
import { isRecord, readJsonObject } from "@/lib/validate";

// Envío público del onboarding (/onboarding/<token>): cuestionario + datos fiscales +
// contrato firmado. El token es de un solo uso y caduca; el negocio, el cliente y el
// formulario salen del enlace, nunca del cuerpo de la petición.
export async function POST(request: NextRequest) {
  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const token = str(body.token);
  const taxName = str(body.tax_name).trim();
  const taxId = str(body.tax_id).trim();
  const taxAddress = str(body.tax_address).trim();
  const signature = str(body.signature);
  const rawAnswers = isRecord(body.answers) ? body.answers : {};

  const admin = adminClient();
  let enlace;
  try {
    enlace = await cargarEnlace(admin, token);
  } catch (e) {
    console.error("onboarding/submit", e);
    return NextResponse.json({ error: "db" }, { status: 500 });
  }
  if (enlace.estado === "invalido") {
    return NextResponse.json({ error: "invalid_link" }, { status: 404 });
  }
  if (enlace.estado === "caducado") {
    return NextResponse.json({ error: "expired" }, { status: 410 });
  }
  if (enlace.estado === "hecho") {
    return NextResponse.json({ error: "already_done" }, { status: 409 });
  }

  // con el contrato ya firmado solo se recoge el cuestionario que faltaba
  if (
    !enlace.firmado &&
    (!signature.startsWith("data:image/png;base64,") ||
      signature.length > 300_000 ||
      taxName.length < 2 ||
      taxName.length > 200 ||
      taxId.length < 5 ||
      taxId.length > 40 ||
      taxAddress.length > 500)
  ) {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }

  // solo claves del formulario de onboarding del negocio, como texto y con tope
  const answers: Record<string, string> = {};
  for (const field of enlace.form?.fields ?? []) {
    const v = rawAnswers[field.key];
    if (v != null && v !== "") answers[field.key] = String(v).slice(0, 4000);
    if (field.required && !answers[field.key]) {
      return NextResponse.json({ error: "missing_required" }, { status: 400 });
    }
  }

  // Todo en una transacción y con el account del enlace: antes se guardaba el contrato,
  // fallaba el cuestionario (sin account_id) y el reintento chocaba con el contrato.
  const { data: result, error } = await admin.rpc("complete_onboarding", {
    p_token: token,
    p_form: enlace.form?.id ?? null,
    p_answers: answers,
    p_tax_name: taxName,
    p_tax_id: taxId,
    p_tax_address: taxAddress,
    p_signature: enlace.firmado ? "" : signature,
  });
  if (error) {
    console.error("onboarding/submit", error.message);
    return NextResponse.json({ error: "db" }, { status: 500 });
  }

  switch (result) {
    case "ok":
    case "answers_saved":
      return NextResponse.json({ ok: true });
    case "invalid_link":
      return NextResponse.json({ error: "invalid_link" }, { status: 404 });
    case "expired":
      return NextResponse.json({ error: "expired" }, { status: 410 });
    case "used":
    case "already_done":
      return NextResponse.json({ error: "already_done" }, { status: 409 });
    default:
      return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
}
