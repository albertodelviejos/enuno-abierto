import Anthropic from "@anthropic-ai/sdk";
import { localToday } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import type { SessionClient } from "@/lib/supabase/app-database";
import { must, SupabaseError } from "@/lib/supabase/must";
import { isOneOf, isOptionalText, isText, isUuid, readJsonObject } from "@/lib/validate";
import { NextResponse, type NextRequest } from "next/server";

export const maxDuration = 300; // la generación puede tardar varios minutos

// Topes de entrada: una transcripción de una hora ronda los 60.000 caracteres, y una
// imagen en base64 de más de ~8 MB ya no la acepta el modelo.
const MAX_TEXT = 80_000;
const MAX_IMAGE = 8_000_000;

// Cada llamada al modelo cuesta dinero: se cuenta en la base (consume_ai_quota), con
// límite por usuario. Si la RPC falla (p. ej. la migración no está aplicada), no se llama.
async function withinQuota(supabase: SessionClient, kind: string) {
  const { data, error } = await supabase.rpc("consume_ai_quota", { p_kind: kind });
  return !error && data === true;
}
const quotaExceeded = () =>
  NextResponse.json({ error: "quota" }, { status: 429 });

// Un fallo de la base no es «no tienes permiso»: solo lo es el rechazo de la RLS
// (42501). Lo demás es un 500 y la UI enseña su mensaje genérico de reintentar.
const dbError = () => NextResponse.json({ error: "db" }, { status: 500 });
const writeFailed = (error: { code?: string }) =>
  error.code === "42501"
    ? NextResponse.json({ error: "forbidden" }, { status: 403 })
    : dbError();

const FICHA_KINDS = {
  anamnesis: {
    system: `Eres el asistente de valoración de un negocio online de entrenamiento personal.
A partir de la transcripción de una videollamada con un cliente, redacta una anamnesis estructurada en español, en texto plano con estos apartados (uno por línea, en mayúsculas, seguidos de su contenido):

PUNTO DE PARTIDA Y CONTEXTO
HISTORIA Y EVOLUCIÓN
DOLOR Y LIMITACIONES ACTUALES
ENFOQUES PROBADOS ANTERIORMENTE
ACTIVIDAD FÍSICA Y TRABAJO
OBJETIVOS
SEÑALES DE ALERTA
OBSERVACIONES PARA EL COACH

Sé fiel a la transcripción: no inventes datos. Si un apartado no se menciona, escribe "No mencionado". Responde únicamente con la anamnesis, sin preámbulo.`,
  },
  llamada: {
    system: `Eres el asistente de un coach de un negocio online de entrenamiento personal.
A partir de la transcripción de una llamada de seguimiento con un cliente que ya entrena contigo, escribe un resumen en español, en texto plano con estos apartados (uno por línea, en mayúsculas, seguidos de su contenido):

CÓMO LLEGA
LO QUE ESTÁ FUNCIONANDO
DIFICULTADES Y EXCUSAS
DOLOR, MOLESTIAS O LESIONES
CAMBIOS ACORDADOS EN EL PLAN
COMPROMISOS DEL CLIENTE
A VIGILAR ANTES DE LA SIGUIENTE LLAMADA

Sé fiel a la transcripción: no inventes datos ni interpretes de más. Si un apartado no se menciona, escribe "No mencionado". Distingue lo que dice el cliente de lo que decide el coach. Responde únicamente con el resumen, sin preámbulo.`,
  },
  resumen: {
    system: `Eres el asistente comercial de un negocio online de entrenamiento personal.
A partir de la conversación con un lead (WhatsApp, email o notas del comercial), escribe un resumen breve en español para el closer antes de la llamada, en texto plano con viñetas "- " agrupadas así:

Situación y objetivo
Qué ha probado ya
Motivación y urgencia
Objeciones o dudas
Siguiente paso recomendado

Máximo 150 palabras. Sé fiel a la conversación: no inventes datos; si algo no se menciona, omítelo. Responde únicamente con el resumen, sin preámbulo.`,
  },
} as const;

type FichaKind = keyof typeof FICHA_KINDS;
const FICHAS = Object.keys(FICHA_KINDS) as FichaKind[];

// Dónde vive cada ficha. Una consulta por tabla, con su columna escrita: con la tabla
// y la columna en variables el compilador no puede comprobar ninguna de las dos.
function fichaExists(supabase: SessionClient, kind: FichaKind, id: string) {
  switch (kind) {
    case "anamnesis":
      return supabase.from("clients").select("id").eq("id", id).maybeSingle();
    case "llamada":
      return supabase.from("client_calls").select("id").eq("id", id).maybeSingle();
    case "resumen":
      return supabase.from("leads").select("id").eq("id", id).maybeSingle();
  }
}

function saveFicha(supabase: SessionClient, kind: FichaKind, id: string, output: string) {
  switch (kind) {
    case "anamnesis":
      // en client_internal: el cliente no la lee (lib/client-internal)
      return supabase
        .from("client_internal")
        .update({ anamnesis: output })
        .eq("client_id", id)
        .select("client_id");
    case "llamada":
      return supabase.from("client_calls").update({ summary: output }).eq("id", id).select("id");
    case "resumen":
      return supabase.from("leads").update({ ia_summary: output }).eq("id", id).select("id");
  }
}

// Lo que no lleva id: el WOD (es del propio cliente) y la factura.
const KINDS_SIN_ID = ["wod", "wod_save", "factura"] as const;

async function generate(
  system: string,
  userContent: string | Anthropic.ContentBlockParam[]
) {
  const anthropic = new Anthropic();
  const stream = anthropic.messages.stream({
    model: "claude-opus-4-8",
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    system,
    messages: [{ role: "user", content: userContent }],
  });
  const message = await stream.finalMessage();
  return message.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

// bloques de contenido con imagen opcional (data URL) para los kinds con visión
function withImage(
  text: string,
  image?: string
): string | Anthropic.ContentBlockParam[] {
  const m = image?.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/);
  if (!m) return text;
  return [
    {
      type: "image",
      source: {
        type: "base64",
        media_type: m[1] as "image/png" | "image/jpeg" | "image/webp" | "image/gif",
        data: m[2],
      },
    },
    { type: "text", text },
  ];
}

// Contexto común de contenido: brief de marca + reglas aprendidas (CNT-03/04)
// Lanza si falla la base: un guion sin el brief ni las reglas del coach no es el que pidió.
async function contentSystem(supabase: SessionClient, forAd: boolean) {
  const [landingResult, rulesResult] = await Promise.all([
    supabase.from("landing_config").select("data").maybeSingle(),
    supabase
      .from("ai_rules")
      .select("rule")
      .eq("scope", "contenido")
      .eq("active", true),
  ]);
  const landing = must(landingResult, "ia landing_config");
  const rules = must(rulesResult, "ia ai_rules");
  const brief =
    (landing?.data as { brand_brief?: string } | null)?.brand_brief ?? "";
  const ruleLines = rules
    .map((r) => `- ${r.rule}`)
    .join("\n");

  return `Eres el guionista de contenido de un negocio online de entrenamiento personal.
${
  forAd
    ? `Escribes guiones de ANUNCIOS de pago (Meta Ads): apertura que califica al público objetivo, agitación del problema, mecanismo y prueba (casos reales), y CTA directa a agendar una valoración gratuita.`
    : `Escribes guiones de reels/videos orgánicos con esta estructura: HOOK (2 primeras líneas, pensadas para frenar el scroll), DESARROLLO (valor concreto en lenguaje hablado, frases cortas) y CTA final.`
}
Texto plano listo para leer en teleprompter. Sin hashtags, sin emojis, sin indicaciones de cámara salvo que se pidan. Responde solo con el guión.
${brief ? `\nBRIEF DE MARCA (voz, tono, filosofía):\n${brief}\n` : ""}${
    ruleLines ? `\nREGLAS APRENDIDAS (cúmplelas siempre):\n${ruleLines}\n` : ""
  }`;
}

function pieceContext(
  piece: {
    title: string;
    hook: string;
    kind: string;
    campaign: string;
    angle: string;
  },
  week: {
    kind: string;
    theme: string;
    lead_magnet: string;
    keyword: string;
  } | null
) {
  const lines = [`Pieza: ${piece.title}`];
  if (piece.hook) lines.push(`Gancho a usar: ${piece.hook}`);
  if (piece.kind === "anuncio") {
    if (piece.campaign) lines.push(`Campaña: ${piece.campaign}`);
    if (piece.angle) lines.push(`Ángulo: ${piece.angle}`);
  }
  if (week) {
    lines.push(
      `Semana temática: ${week.kind}${week.theme ? ` — ${week.theme}` : ""}`
    );
    if (week.lead_magnet) lines.push(`Lead magnet: ${week.lead_magnet}`);
    if (week.keyword)
      lines.push(
        `CTA de ManyChat: pedir comentario con la palabra "${week.keyword}"`
      );
  }
  return lines.join("\n");
}

export async function POST(request: NextRequest) {
  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const { kind, id: rawId, text: rawText, image: rawImage } = body;
  if (!isText(kind, 40) || !(isUuid(rawId) || isOneOf(KINDS_SIN_ID, kind))) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const id = isUuid(rawId) ? rawId : "";
  const saveRule = body.save_rule === true;
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "no_api_key" }, { status: 503 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "auth" }, { status: 401 });

  if (!isOptionalText(rawText, MAX_TEXT) || !isOptionalText(rawImage, MAX_IMAGE)) {
    return NextResponse.json({ error: "too_large" }, { status: 413 });
  }
  const text = rawText ?? undefined;
  const image = rawImage ?? undefined;

  // Todo es del equipo salvo el WOD, que es del cliente. Antes se comprobaba DESPUÉS de
  // generar (al guardar, por RLS): cualquiera con sesión podía gastar llamadas al modelo.
  const { data: role, error: roleError } = await supabase.rpc("my_role");
  if (roleError) return dbError();
  const forClient = kind === "wod" || kind === "wod_save";
  if (!forClient && !role) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  try {
    // Ficha clínica / lead (IA1)
    if (isOneOf(FICHAS, kind)) {
      if (!text?.trim())
        return NextResponse.json({ error: "bad_request" }, { status: 400 });
      // la fila tiene que existir y verse con su sesión ANTES de generar
      const { data: row, error: rowError } = await fichaExists(supabase, kind, id);
      if (rowError) return NextResponse.json({ error: "db" }, { status: 500 });
      if (!row)
        return NextResponse.json({ error: "forbidden" }, { status: 403 });
      if (!(await withinQuota(supabase, kind))) return quotaExceeded();
      const output = await generate(FICHA_KINDS[kind].system, text);
      if (!output)
        return NextResponse.json({ error: "ia_empty" }, { status: 502 });
      const { error, data } = await saveFicha(supabase, kind, id, output);
      if (error) return writeFailed(error);
      // sin filas actualizadas: la RLS no le deja escribir esa ficha
      if (!data.length) return NextResponse.json({ error: "forbidden" }, { status: 403 });
      return NextResponse.json({ output });
    }

    // Guión de pieza (CNT-03 / ADS-02) y regeneración con ajuste (CNT-04)
    if (kind === "guion" || kind === "ajuste") {
      const { data: piece, error: pieceError } = await supabase
        .from("content_pieces")
        .select("*, content_weeks(*)")
        .eq("id", id)
        .maybeSingle();
      if (pieceError) return dbError();
      if (!piece)
        return NextResponse.json({ error: "forbidden" }, { status: 403 });

      if (kind === "ajuste" && saveRule && text?.trim()) {
        // La regla aprendida es lo que el coach ha pedido guardar: si no se guarda,
        // se dice antes de generar (y gastar cuota) en vez de perderla callada.
        const { error: ruleError } = await supabase
          .from("ai_rules")
          .insert({ rule: text.trim() });
        if (ruleError) return NextResponse.json({ error: "db" }, { status: 500 });
      }

      if (!(await withinQuota(supabase, kind))) return quotaExceeded();
      const system = await contentSystem(supabase, piece.kind === "anuncio");
      const context = pieceContext(piece, piece.content_weeks);
      const userText =
        kind === "ajuste"
          ? `${context}\n\nGUIÓN ACTUAL:\n${piece.script}\n\nReescribe el guión aplicando este ajuste: ${text ?? ""}`
          : `${context}${text?.trim() ? `\n\nIndicaciones extra: ${text}` : ""}\n\nEscribe el guión.`;

      const output = await generate(system, userText);
      if (!output)
        return NextResponse.json({ error: "ia_empty" }, { status: 502 });
      const { error } = await supabase
        .from("content_pieces")
        .update({
          script: output,
          status: piece.status === "idea" ? "guion" : piece.status,
        })
        .eq("id", id);
      if (error) return writeFailed(error);
      return NextResponse.json({ output });
    }

    // 7 historias de la semana (CNT-05)
    if (kind === "historias") {
      const { data: week, error: weekError } = await supabase
        .from("content_weeks")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (weekError) return dbError();
      if (!week)
        return NextResponse.json({ error: "forbidden" }, { status: 403 });

      if (!(await withinQuota(supabase, kind))) return quotaExceeded();
      const system = await contentSystem(supabase, false);
      const userText = `${pieceContext({ title: "Historias de la semana", hook: "", kind: "historia", campaign: "", angle: "" }, week)}

Genera 7 historias de Instagram para esta semana, una por día de lunes a domingo. Cada historia debe incluir: primera línea "Día N — título corto", después TEXTO EN PANTALLA, QUÉ GRABAR O MOSTRAR y STICKER/CTA. Separa cada historia con una línea que contenga exactamente ###`;

      const output = await generate(system, userText);
      const parts = output
        .split(/\n?###\n?/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 7);
      if (!parts.length)
        return NextResponse.json({ error: "ia_empty" }, { status: 502 });

      const rows = parts.map((script) => ({
        week_id: id,
        kind: "historia",
        status: "guion",
        title: script.split("\n")[0].slice(0, 120),
        script,
      }));
      const { error } = await supabase.from("content_pieces").insert(rows);
      if (error) return writeFailed(error);
      return NextResponse.json({ created: rows.length });
    }

    // APP-06: adaptar WOD — foto de pizarra o texto -> versión adaptada
    if (kind === "wod" || kind === "wod_save") {
      const { data: clientId, error: clientIdError } = await supabase.rpc("my_client_id");
      if (clientIdError) return dbError();
      if (!clientId)
        return NextResponse.json({ error: "forbidden" }, { status: 403 });

      if (kind === "wod_save") {
        if (!text?.trim())
          return NextResponse.json({ error: "bad_request" }, { status: 400 });
        // service role: hay que sellar el account a mano (el trigger no lo deduce y
        // account_id es NOT NULL). my_client_id() ya resuelve en el account activo.
        const { data: accountId, error: accountError } = await supabase.rpc(
          "current_account_id"
        );
        if (accountError) return dbError();
        if (typeof accountId !== "string")
          return NextResponse.json({ error: "forbidden" }, { status: 403 });
        const { adminClient } = await import("@/lib/supabase/admin");
        const { error } = await adminClient().from("client_sessions").insert({
          account_id: accountId,
          client_id: clientId,
          date: localToday(),
          title: "WOD adaptado 🤖",
          blocks: [{ name: "", content: text, exercise_ids: [] }],
        });
        if (error) return writeFailed(error);
        return NextResponse.json({ saved: true });
      }

      if (!text?.trim() && !image)
        return NextResponse.json({ error: "bad_request" }, { status: 400 });
      if (!(await withinQuota(supabase, kind))) return quotaExceeded();

      // Sin las limitaciones el WOD saldría «sin cambios» para alguien con una lesión:
      // si no se pueden leer, no se adapta.
      const { data: constraints, error: constraintsError } = await supabase
        .from("client_constraints")
        .select("kind, note, exercises(name)")
        .eq("client_id", clientId)
        .eq("active", true);
      if (constraintsError) return dbError();
      const constraintLines = constraints
        .map((c) => {
          const ex = Array.isArray(c.exercises) ? c.exercises[0] : c.exercises;
          return `- ${c.kind}${ex?.name ? ` en ${ex.name}` : " general"}: ${c.note}`;
        })
        .join("\n");

      const output = await generate(
        `Eres el coach de un negocio online de entrenamiento personal. El cliente te pasa el WOD de su box (foto de la pizarra o texto). Tu trabajo:
1. TRANSCRIPCIÓN: transcribe el WOD tal cual (si es foto).
2. VERSIÓN ADAPTADA: reescribe el WOD aplicando las limitaciones del cliente — sustituye o escala los ejercicios afectados y explica en una línea cada cambio.
Texto plano, claro, listo para entrenar. Si no hay limitaciones que afecten, dilo y deja el WOD igual.${
          constraintLines
            ? `\n\nLIMITACIONES ACTIVAS DEL CLIENTE:\n${constraintLines}`
            : "\n\nEl cliente no tiene limitaciones activas registradas."
        }`,
        withImage(text?.trim() || "Aquí está la foto del WOD.", image)
      );
      if (!output)
        return NextResponse.json({ error: "ia_empty" }, { status: 502 });
      return NextResponse.json({ output });
    }

    // EXT-01: factura (texto o foto) -> datos del gasto
    if (kind === "factura") {
      // los gastos son del admin (policy "expenses: admin gestiona")
      if (role !== "admin")
        return NextResponse.json({ error: "forbidden" }, { status: 403 });
      if (!text?.trim() && !image)
        return NextResponse.json({ error: "bad_request" }, { status: 400 });
      if (!(await withinQuota(supabase, kind))) return quotaExceeded();

      const output = await generate(
        `Extrae los datos de esta factura o ticket para registrarla como gasto. Responde ÚNICAMENTE con un JSON válido, sin nada más:
{"date": "AAAA-MM-DD", "category": "ads|software|equipo|gestoría|material|general", "concept": "proveedor y concepto breve", "amount": importe_total_numérico}
Si falta la fecha usa la de hoy (${localToday()}). El importe es el total con impuestos.`,
        withImage(text?.trim() || "Aquí está la factura.", image)
      );
      try {
        const parsed = JSON.parse(output.replace(/^```json?\n?|```$/g, "").trim());
        return NextResponse.json({ expense: parsed });
      } catch {
        return NextResponse.json({ error: "ia_failed" }, { status: 502 });
      }
    }

    // Acta de reunión con IA (MTG-03)
    if (kind === "reunion") {
      if (!text?.trim())
        return NextResponse.json({ error: "bad_request" }, { status: 400 });
      const { data: meeting, error: meetingError } = await supabase
        .from("meetings")
        .select("id, kind, agenda")
        .eq("id", id)
        .maybeSingle();
      if (meetingError) return dbError();
      if (!meeting)
        return NextResponse.json({ error: "forbidden" }, { status: 403 });
      if (!(await withinQuota(supabase, kind))) return quotaExceeded();

      const output = await generate(
        `Eres el asistente de un negocio online de entrenamiento personal. A partir de la transcripción o notas de una reunión del equipo, redacta el acta en español, en texto plano con estos apartados:

PUNTOS TRATADOS (viñetas breves)
DECISIONES (viñetas)
TAREAS (una por línea: "- [responsable] tarea — fecha si se menciona")

Sé fiel al texto: no inventes acuerdos. Responde solo con el acta.`,
        `Tipo de reunión: ${meeting.kind}${meeting.agenda ? `\nOrden del día: ${meeting.agenda}` : ""}\n\nTRANSCRIPCIÓN/NOTAS:\n${text}`
      );
      if (!output)
        return NextResponse.json({ error: "ia_empty" }, { status: 502 });
      const { error } = await supabase
        .from("meetings")
        .update({ minutes: output })
        .eq("id", id);
      if (error) return writeFailed(error);
      return NextResponse.json({ output });
    }

    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  } catch (err) {
    console.error("[ia]", err);
    if (err instanceof SupabaseError) return dbError();
    return NextResponse.json({ error: "ia_failed" }, { status: 502 });
  }
}
