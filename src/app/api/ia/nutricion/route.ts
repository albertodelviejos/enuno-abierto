import Anthropic from "@anthropic-ai/sdk";
import { requireStaffApi } from "@/lib/auth";
import { NextResponse, type NextRequest } from "next/server";
import { clientNutritionContext } from "@/lib/nutrition-context";
import { ageFrom, energyTarget, readEnergyProfile } from "@/lib/nutrition";
import { isOptionalText, isOptionalUuid, readJsonObject } from "@/lib/validate";

export const maxDuration = 300; // la generación puede tardar varios minutos

// NUT-06 Nutri AI: genera un plan nutricional (día o semana) desde parámetros
// y lo guarda como plan editable (nunca se entrega directo al cliente: si se
// indica client_id el plan queda asignado, pero el coach lo revisa en el
// editor antes de que el cliente lo vea como activo... el coach decide).
// Mismo patrón que /api/ia: Anthropic SDK + escritura vía supabase con RLS.

type AiIngredient = { food_id: number; grams: number };
type AiRecipe = {
  key: string;
  name: string;
  preparation: string;
  ingredients: AiIngredient[];
};
type AiMeal = { slot: string; recipe: string; alternatives?: string[] };
type AiDay = { name: string; meals: AiMeal[] };
type AiPlan = {
  name: string;
  target_kcal: number;
  target_protein_g: number;
  target_carbs_g: number;
  target_fat_g: number;
  recipes: AiRecipe[];
  days: AiDay[];
};

const SLOTS = ["desayuno", "media_manana", "comida", "merienda", "cena", "snack"];

async function generate(system: string, userText: string) {
  const anthropic = new Anthropic();
  const stream = anthropic.messages.stream({
    model: "claude-opus-4-8",
    max_tokens: 30000,
    thinking: { type: "adaptive" },
    system,
    messages: [{ role: "user", content: userText }],
  });
  const message = await stream.finalMessage();
  return message.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

const dbError = () => NextResponse.json({ error: "db" }, { status: 500 });

export async function POST(request: NextRequest) {
  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const { objetivo, kcal, dias, restricciones, preferencias, ajuste_pct } = body;
  // "" o null = plan sin cliente, como hasta ahora
  const client_id = body.client_id || null;
  const numDays = dias === 7 ? 7 : 1;
  if (typeof objetivo !== "string" || !objetivo.trim() || !isOptionalUuid(client_id)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  // texto libre que va al prompt: con tope, para que nadie pague un prompt de megas
  if (
    [objetivo, restricciones, preferencias].some((v) => v !== null && !isOptionalText(v, 4000))
  ) {
    return NextResponse.json({ error: "too_large" }, { status: 413 });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "no_api_key" }, { status: 503 });
  }

  const auth = await requireStaffApi(["admin", "coach"]);
  if (!auth.ok) return auth.response;
  const { supabase } = auth;

  // Ficha del cliente, si el plan es para alguien concreto.
  const clientId = client_id;
  let ctx: Awaited<ReturnType<typeof clientNutritionContext>> = null;
  if (clientId) {
    try {
      ctx = await clientNutritionContext(supabase, clientId);
    } catch (err) {
      console.error("[ia/nutricion] ficha", err);
      return dbError();
    }
  }
  if (clientId && !ctx) {
    return NextResponse.json({ error: "client_not_found" }, { status: 404 });
  }

  // Las kcal objetivo salen de la ficha, no del modelo. Si el coach las escribe
  // a mano, mandan las suyas; si no, se calculan; si no hay datos para
  // calcularlas, no se genera nada y se dice exactamente qué falta.
  let targetKcal = Number(kcal) > 0 ? Math.round(Number(kcal)) : null;
  let energy: ReturnType<typeof energyTarget> | null = null;
  if (!targetKcal) {
    if (!ctx) {
      return NextResponse.json(
        { error: "missing_kcal", missing: ["calorías objetivo"] },
        { status: 400 }
      );
    }
    const profile = readEnergyProfile(ctx);
    if (!profile.ok) {
      return NextResponse.json(
        { error: "missing_profile", missing: profile.missing },
        { status: 400 }
      );
    }
    // Ojo con Number(null) === 0: sin ajuste explícito, déficit por defecto.
    // El rango se acota: el suelo del basal ya protege por abajo, pero un
    // superávit desbocado no lo cubre nadie.
    const raw = typeof ajuste_pct === "number" ? ajuste_pct : Number.NaN;
    const adjustPct = Number.isFinite(raw) ? Math.min(30, Math.max(-40, raw)) : -20;
    energy = energyTarget(profile.profile, adjustPct);
    targetKcal = energy.kcal;
  }

  const [
    { data: foods, error: foodsError },
    { data: landing, error: landingError },
    { data: nutriRules, error: rulesError },
  ] = await Promise.all([
      supabase
        .from("foods")
        .select("id, name, kcal, protein_g, carbs_g, fat_g")
        .order("name"),
      supabase.from("landing_config").select("data").maybeSingle(),
      supabase
        .from("ai_rules")
        .select("rule")
        .eq("scope", "nutricion")
        .eq("active", true),
    ]);
  // sin el brief o las reglas el plan saldría sin las indicaciones del coach, y sin
  // alimentos el error diría «no hay catálogo»: un fallo es un fallo
  if (foodsError || landingError || rulesError) return dbError();
  if (!foods?.length) {
    return NextResponse.json({ error: "no_foods" }, { status: 400 });
  }
  const foodIds = new Set(foods.map((f) => f.id));
  const catalog = foods
    .map(
      (f) =>
        `${f.id}|${f.name}|${f.kcal} kcal|P ${f.protein_g}|H ${f.carbs_g}|G ${f.fat_g}`
    )
    .join("\n");

  // Capa editorial configurable por el coach (brief + reglas de ámbito
  // nutrición). El contrato JSON de más abajo NO es configurable: si se toca,
  // revienta el parseo y la escritura en las tablas del plan.
  const brief =
    (landing?.data as { nutricion_brief?: string } | null)?.nutricion_brief ?? "";
  const ruleLines = (nutriRules ?? [])
    .map((r) => `- ${r.rule}`)
    .join("\n");
  const editorial = `${
    brief
      ? `\nFILOSOFÍA Y ENFOQUE DE ESTE NEGOCIO (mandan sobre la perfección nutricional: prioriza que el cliente pueda sostener el plan):\n${brief}\n`
      : ""
  }${ruleLines ? `\nREGLAS DEL COACH (cúmplelas siempre):\n${ruleLines}\n` : ""}`;

  const system = `Eres el nutricionista de un negocio online de entrenamiento personal en España.
Diseñas planes nutricionales estructurados por día y comida usando ÚNICAMENTE alimentos del catálogo (referéncialos por su id numérico). Cocina española sencilla y real.
Escribes en español de España (castellano), nunca en español latinoamericano.
${editorial}
CATÁLOGO DE ALIMENTOS (id|nombre|kcal|proteína|hidratos|grasa, por 100 g):
${catalog}

Responde ÚNICAMENTE con un JSON válido (sin markdown, sin comentarios, sin texto antes o después) con esta forma exacta:
{
  "name": "nombre corto del plan",
  "target_kcal": número,
  "target_protein_g": número,
  "target_carbs_g": número,
  "target_fat_g": número,
  "recipes": [
    {
      "key": "r1",
      "name": "nombre del plato",
      "preparation": "preparación breve en 2-4 pasos separados por saltos de línea",
      "ingredients": [{ "food_id": id_del_catalogo, "grams": gramos }]
    }
  ],
  "days": [
    {
      "name": "Lunes",
      "meals": [
        { "slot": "desayuno", "recipe": "r1", "alternatives": ["r2"] }
      ]
    }
  ]
}

Reglas:
- slots válidos: ${SLOTS.join(", ")}. Cada día: desayuno, comida y cena obligatorios; añade media_manana y/o merienda si ayudan a cuadrar las kcal.
- Cada comida lleva una receta principal y, cuando tenga sentido (intolerancias/gustos), 1 alternativa equivalente en macros.
- Cantidades en gramos por ración; la suma diaria debe quedar a ±5 % del objetivo de kcal con un reparto de macros coherente con el objetivo.
- Reutiliza recetas entre días para simplificar la lista de la compra.
- Respeta SIEMPRE las restricciones y alergias: ningún ingrediente prohibido, ni en las alternativas.
- Las kcal objetivo vienen calculadas y son innegociables: cópialas tal cual en target_kcal.`;

  // Restricciones y gustos: los de la ficha y los que el coach escriba para
  // este plan concreto. Las alergias de la ficha nunca se pierden por olvidar
  // teclearlas aquí.
  const merge = (fromForm: unknown, fromFile: string | undefined) =>
    [typeof fromForm === "string" ? fromForm.trim() : "", (fromFile ?? "").trim()]
      .filter(Boolean)
      .join(". ");
  const allRestrictions = merge(restricciones, ctx?.food_restrictions);
  const allPreferences = merge(preferencias, ctx?.food_preferences);

  const ficha = ctx
    ? `
FICHA DEL CLIENTE:
- Nombre: ${ctx.full_name}${
        ctx.sex ? `\n- Sexo: ${ctx.sex}` : ""
      }${ctx.birth_date ? `\n- Edad: ${ageFrom(ctx.birth_date)} años` : ""}${
        ctx.height_cm ? `\n- Altura: ${ctx.height_cm} cm` : ""
      }${ctx.weightKg ? `\n- Peso actual: ${ctx.weightKg} kg` : ""}${
        ctx.activity_level ? `\n- Nivel de actividad: ${ctx.activity_level}` : ""
      }${ctx.objective?.trim() ? `\n- Objetivo registrado: ${ctx.objective.trim()}` : ""}${
        ctx.anamnesis?.trim()
          ? `\n- Valoración inicial: ${ctx.anamnesis.trim()}`
          : ""
      }
`
    : "";

  const userText = `Genera un plan de ${numDays === 7 ? "7 días (semana completa, lunes a domingo)" : "1 día"}.
Objetivo: ${objetivo}
${ficha}
Kcal objetivo por día: ${targetKcal}${
    energy
      ? ` (calculadas: gasto estimado ${energy.tdee} kcal, metabolismo basal ${energy.bmr} kcal${
          energy.floored ? "; el déficit se ha recortado para no bajar del basal" : ""
        })`
      : " (indicadas por el coach)"
  }
Usa exactamente esa cifra como target_kcal. No la recalcules.
${allRestrictions ? `Restricciones y alergias: ${allRestrictions}` : "Sin restricciones ni alergias declaradas."}
${allPreferences ? `Preferencias: ${allPreferences}` : ""}`;

  try {
    // cuota por usuario (consume_ai_quota); si la RPC falla, no se llama al modelo
    const { data: allowed, error: quotaError } = await supabase.rpc(
      "consume_ai_quota",
      { p_kind: "nutricion" }
    );
    if (quotaError || allowed !== true) {
      return NextResponse.json({ error: "quota" }, { status: 429 });
    }
    const output = await generate(system, userText);
    let plan: AiPlan;
    try {
      plan = JSON.parse(output.replace(/^```json?\n?|```$/g, "").trim());
    } catch {
      return NextResponse.json({ error: "ia_failed" }, { status: 502 });
    }
    if (!plan?.recipes?.length || !plan?.days?.length) {
      return NextResponse.json({ error: "ia_empty" }, { status: 502 });
    }

    // Recetas: ingredientes con food_id desconocido se descartan
    const recipeRows = plan.recipes.map((r) => ({
      name: r.name || "Plato sin nombre",
      preparation: r.preparation || "",
      description: "",
      tags: "ia",
      servings: 1,
    }));
    const { data: newRecipes, error: recErr } = await supabase
      .from("recipes")
      .insert(recipeRows)
      .select("id");
    if (recErr || !newRecipes?.length) return dbError();
    const recipeIdByKey = new Map<string, string>(
      plan.recipes.map((r, i) => [r.key, newRecipes[i].id])
    );

    const ingredientRows = plan.recipes.flatMap((r, ri) =>
      (r.ingredients ?? [])
        .filter((i) => foodIds.has(i.food_id) && Number(i.grams) > 0)
        .map((i, pos) => ({
          recipe_id: newRecipes[ri].id,
          food_id: i.food_id,
          grams: Number(i.grams),
          position: pos,
        }))
    );
    if (ingredientRows.length) {
      const { error } = await supabase
        .from("recipe_ingredients")
        .insert(ingredientRows);
      if (error) return dbError();
    }

    const { data: newPlan, error: planErr } = await supabase
      .from("meal_plans")
      .insert({
        client_id: clientId,
        // Borrador: la columna tiene default true y la app del cliente enseña el
        // plan activo más reciente, así que el plan salía publicado (y a medias,
        // mientras se insertaban días y comidas) antes de que el coach lo revisara.
        // Se activa a mano en el editor.
        ...(clientId ? { active: false } : {}),
        name: plan.name || `Plan IA — ${objetivo}`.slice(0, 80),
        notes: `Generado con IA. Objetivo: ${objetivo}. Kcal objetivo: ${targetKcal}${
          energy ? ` (calculadas sobre un gasto de ${energy.tdee} kcal)` : ""
        }.${
          allRestrictions ? ` Restricciones: ${allRestrictions}.` : ""
        } Revísalo antes de darlo por bueno.`,
        // El objetivo calórico es el calculado, no el que devuelva el modelo
        target_kcal: targetKcal,
        target_protein_g:
          Number(plan.target_protein_g) > 0 ? Math.round(plan.target_protein_g) : null,
        target_carbs_g:
          Number(plan.target_carbs_g) > 0 ? Math.round(plan.target_carbs_g) : null,
        target_fat_g:
          Number(plan.target_fat_g) > 0 ? Math.round(plan.target_fat_g) : null,
      })
      .select("id")
      .single();
    if (planErr || !newPlan) return dbError();

    // si algo falla a partir de aquí, el plan a medias no se queda en la lista
    const discard = async () => {
      const { error } = await supabase.from("meal_plans").delete().eq("id", newPlan.id);
      if (error) console.error("[ia/nutricion] plan a medias sin borrar", newPlan.id, error.message);
    };

    const days = plan.days.slice(0, numDays);
    const { data: newDays, error: daysErr } = await supabase
      .from("meal_plan_days")
      .insert(
        days.map((d, i) => ({
          plan_id: newPlan.id,
          day_index: i + 1,
          name: d.name || "",
        }))
      )
      .select("id, day_index");
    if (daysErr || !newDays?.length) {
      await discard();
      return dbError();
    }
    const dayIdByIndex = new Map<number, string>(
      newDays.map((d) => [d.day_index, d.id])
    );

    // Comidas: se insertan en orden y las alternativas se casan por posición
    const mealRows: {
      day_id: string;
      slot: string;
      position: number;
      recipe_id: string | null;
    }[] = [];
    const altSpecs: string[][] = [];
    days.forEach((d, di) => {
      (d.meals ?? []).forEach((m, pos) => {
        const dayId = dayIdByIndex.get(di + 1);
        const recipeId = recipeIdByKey.get(m.recipe) ?? null;
        if (!dayId) return;
        mealRows.push({
          day_id: dayId,
          slot: SLOTS.includes(m.slot) ? m.slot : "snack",
          position: pos,
          recipe_id: recipeId,
        });
        altSpecs.push(m.alternatives ?? []);
      });
    });
    if (mealRows.length) {
      const { data: newMeals, error: mealsErr } = await supabase
        .from("meals")
        .insert(mealRows)
        .select("id");
      if (mealsErr || !newMeals?.length) {
        await discard();
        return dbError();
      }
      const altRows = newMeals.flatMap((meal, i) =>
        altSpecs[i]
          .map((key) => recipeIdByKey.get(key))
          .filter((rid): rid is string => Boolean(rid))
          .map((rid, pos) => ({
            meal_id: meal.id,
            recipe_id: rid,
            position: pos,
          }))
      );
      if (altRows.length) {
        // sin alternativas el plan sale cojo y sin avisar: mismo trato que el resto
        const { error: altError } = await supabase.from("meal_alternatives").insert(altRows);
        if (altError) {
          await discard();
          return dbError();
        }
      }
    }

    return NextResponse.json({ plan_id: newPlan.id });
  } catch (err) {
    console.error("[ia/nutricion]", err);
    return NextResponse.json({ error: "ia_failed" }, { status: 502 });
  }
}
