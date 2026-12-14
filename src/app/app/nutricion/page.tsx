import { createClient } from "@/lib/supabase/server";
import { requireClient } from "@/lib/auth";
import { localToday } from "@/lib/dates";
import Link from "next/link";
import type {
  Food,
  Meal,
} from "@/lib/types";
import { AppNutricion } from "@/components/app-nutricion";


// NUT-05: plan nutricional del cliente — plan del día, recetas con
// preparación, registro de cumplimiento por comida y lista de la compra.
export default async function AppNutricionPage() {
  // sin ficha de cliente en el negocio activo, a /app, que lo explica
  const { clientId } = await requireClient();
  const supabase = await createClient();

  const { data: plan } = await supabase
    .from("meal_plans")
    .select("*")
    .eq("client_id", clientId)
    .eq("active", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!plan) {
    return (
      <div className="space-y-4">
        <Link href="/app" className="text-sm opacity-60 hover:opacity-100">
          ← Mi plan
        </Link>
        <p className="py-8 text-center text-sm opacity-60">
          Aún no tienes plan nutricional. Tu coach te lo asignará en breve.
        </p>
      </div>
    );
  }

  const today = localToday();
  const { data: days } = await supabase
    .from("meal_plan_days")
    .select("*")
    .eq("plan_id", plan.id)
    .order("day_index");
  const dayIds = (days ?? []).map((d) => d.id);
  const { data: meals } = dayIds.length
    ? await supabase.from("meals").select("*").in("day_id", dayIds)
    : { data: [] };
  const allMeals = (meals as Meal[]) ?? [];
  const mealIds = allMeals.map((m) => m.id);
  const recipeIds = [
    ...new Set(allMeals.map((m) => m.recipe_id).filter(Boolean)),
  ] as string[];

  const { data: alternatives } = mealIds.length
    ? await supabase.from("meal_alternatives").select("*").in("meal_id", mealIds)
    : { data: [] };
  const allRecipeIds = [
    ...new Set([
      ...recipeIds,
      ...(alternatives ?? []).map((a) => a.recipe_id),
    ]),
  ];

  const [{ data: recipes }, { data: ingredients }, { data: logs }] =
    await Promise.all([
      allRecipeIds.length
        ? supabase.from("recipes").select("*").in("id", allRecipeIds)
        : Promise.resolve({ data: [] }),
      allRecipeIds.length
        ? supabase
            .from("recipe_ingredients")
            .select("*")
            .in("recipe_id", allRecipeIds)
        : Promise.resolve({ data: [] }),
      mealIds.length
        ? supabase
            .from("meal_logs")
            .select("*")
            .eq("client_id", clientId)
            .eq("date", today)
        : Promise.resolve({ data: [] }),
    ]);

  const foodIds = [
    ...new Set(
      (ingredients ?? []).map((i) => i.food_id)
    ),
  ];
  const { data: foods } = foodIds.length
    ? await supabase.from("foods").select("*").in("id", foodIds)
    : { data: [] };

  return (
    <div className="space-y-4">
      <Link href="/app" className="text-sm opacity-60 hover:opacity-100">
        ← Mi plan
      </Link>
      <AppNutricion
        clientId={clientId}
        plan={plan}
        days={days ?? []}
        meals={allMeals}
        alternatives={alternatives ?? []}
        recipes={recipes ?? []}
        ingredients={ingredients ?? []}
        foods={(foods as Food[]) ?? []}
        logs={logs ?? []}
        today={today}
      />
    </div>
  );
}
