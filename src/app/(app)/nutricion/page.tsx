import { createClient } from "@/lib/supabase/server";
import type { AiRule } from "@/lib/types";
import { MealPlansList } from "@/components/meal-plans-list";
import { NutriAi } from "@/components/nutri-ai";
import { RecipesList } from "@/components/recipes-list";
import { FoodsManager } from "@/components/foods-manager";
import { AiRulesSettings } from "@/components/ai-rules-settings";
import { FOODS_PAGE, foodCategories, foodsByIds, searchFoods } from "@/lib/foods";


export default async function NutricionPage() {
  const supabase = await createClient();
  const [
    { data: plans },
    { data: recipes },
    { data: ingredients },
    firstFoods,
    categories,
    { data: clients },
    { data: landing },
    { data: rules },
  ] = await Promise.all([
    supabase
      .from("meal_plans")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase.from("recipes").select("*").order("name"),
    supabase.from("recipe_ingredients").select("*"),
    // foods no se baja entera: la primera página y el total para la biblioteca…
    searchFoods(supabase, "", FOODS_PAGE),
    foodCategories(supabase),
    supabase
      .from("clients")
      .select("id, full_name")
      .eq("status", "activo")
      .is("archived_at", null)
      .order("full_name"),
    supabase.from("landing_config").select("data").maybeSingle(),
    supabase.from("ai_rules").select("*").eq("scope", "nutricion").order("id"),
  ]);

  const clientRefs = clients ?? [];
  const ingredientRows = ingredients ?? [];
  // …y, para las macros de las recetas, solo los alimentos que usan
  const ingredientFoods = await foodsByIds(
    supabase,
    ingredientRows.map((i) => i.food_id)
  );

  return (
    <div className="max-w-3xl space-y-10">
      <h1 className="text-xl font-semibold">Nutrición</h1>
      <MealPlansList plans={plans ?? []} clients={clientRefs} />
      <NutriAi clients={clientRefs} />
      <AiRulesSettings
        scope="nutricion"
        briefKey="nutricion_brief"
        title="Enfoque nutricional e IA"
        description="El enfoque y las reglas se inyectan en cada plan que genera la IA."
        briefLabel="Enfoque nutricional (filosofía, cliente tipo, qué evitar)"
        briefPlaceholder="Ej. Cliente tipo: hombres de 37-57 años que quieren perder 5-20 kg de grasa abdominal. Filosofía: sin dietas, disfrutando del proceso y manteniéndolo. Nada de menús ultra restrictivos ni listas de alimentos prohibidos: prioriza la adherencia por encima de la perfección…"
        rulePlaceholder='Nueva regla (ej. "nunca eliminar un grupo de alimentos entero")'
        data={(landing?.data as Record<string, unknown>) ?? {}}
        rules={(rules as AiRule[]) ?? []}
      />
      <RecipesList
        recipes={recipes ?? []}
        ingredients={ingredientRows}
        foods={ingredientFoods}
      />
      <FoodsManager
        initial={firstFoods.items}
        total={firstFoods.count}
        categories={categories}
      />
    </div>
  );
}
