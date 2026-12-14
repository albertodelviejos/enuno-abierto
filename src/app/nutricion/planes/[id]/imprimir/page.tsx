import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import type {
  Meal,
  MealSlot,
  Recipe,
} from "@/lib/types";
import { PrintButton } from "@/components/print-button";
import { getBranding } from "@/lib/branding";
import { foodsByIds } from "@/lib/foods";
import {
  MEAL_SLOTS,
  dayMacros,
  fmtGrams,
  foodsById,
  recipeMacros,
} from "@/lib/nutrition";


// Menú semanal imprimible: los 7 días en horizontal, como se entrega al
// cliente. El "PDF" es imprimir → guardar como PDF, igual que las facturas.
// Fuera del grupo (app) a propósito: sin la navegación del panel.
export default async function PlanImprimiblePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: plan } = await supabase
    .from("meal_plans")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!plan) notFound();

  const { data: daysRaw } = await supabase
    .from("meal_plan_days")
    .select("*")
    .eq("plan_id", id)
    .order("day_index");
  const days = daysRaw ?? [];
  const dayIds = days.map((d) => d.id);

  const [{ data: mealsRaw }, { data: recipesRaw }, { data: ingredientsRaw }, { data: client }, branding] =
    await Promise.all([
      dayIds.length
        ? supabase.from("meals").select("*").in("day_id", dayIds)
        : Promise.resolve({ data: [] }),
      supabase.from("recipes").select("*"),
      supabase.from("recipe_ingredients").select("*"),
      plan.client_id
        ? supabase
            .from("clients")
            .select("full_name")
            .eq("id", plan.client_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      getBranding(),
    ]);

  const meals = (mealsRaw as Meal[]) ?? [];
  const recipes = recipesRaw ?? [];
  const ingredients = ingredientsRaw ?? [];
  // solo los alimentos que usan las recetas, no la tabla entera (PostgREST corta a 1000)
  const foods = foodsById(
    await foodsByIds(
      supabase,
      ingredients.map((i) => i.food_id)
    )
  );
  const recipeById = new Map(recipes.map((r) => [r.id, r]));
  const clientName = client?.full_name ?? null;
  const p = plan;

  // Solo las franjas que este plan usa: un menú de 3 comidas no imprime
  // filas vacías de merienda y snack.
  const usedSlots = MEAL_SLOTS.filter((s) =>
    meals.some((m) => m.slot === s.key)
  );

  // Recetas que el plan usa de verdad, en el orden en que aparecen en la semana
  const usedRecipes = [
    ...new Map(
      meals
        .map((m) => (m.recipe_id ? recipeById.get(m.recipe_id) : null))
        .filter((r): r is Recipe => Boolean(r))
        .map((r) => [r.id, r])
    ).values(),
  ];

  const mealsOf = (dayId: string, slot: MealSlot) =>
    meals
      .filter((m) => m.day_id === dayId && m.slot === slot)
      .sort((a, b) => a.position - b.position);

  return (
    // Fondo blanco y texto negro fijos: en modo oscuro, esta hoja se imprime igual
    <main className="mx-auto min-h-screen w-full max-w-[1500px] space-y-5 bg-card p-8 text-foreground print:p-0">
      {/* Apaisado: los 7 días solo caben en horizontal */}
      <style>{`@page { size: A4 landscape; margin: 10mm; }`}</style>
      <header className="flex items-start justify-between gap-6">
        <div className="flex items-center gap-4">
          {branding.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={branding.logo}
              alt={branding.name}
              className="h-14 w-auto object-contain"
            />
          )}
          <div>
            <h1 className="text-xl font-semibold">{p.name}</h1>
            <p className="text-sm opacity-70">
              {clientName ? `Plan de ${clientName}` : "Plantilla de menú"}
              {p.target_kcal ? ` · objetivo ${p.target_kcal} kcal/día` : ""}
            </p>
          </div>
        </div>
        <PrintButton />
      </header>

      <table className="w-full table-fixed border-collapse text-[11px] leading-snug">
        <thead>
          <tr>
            <th className="w-24 border border-black/20 bg-black/5 p-2 text-left font-medium">
              &nbsp;
            </th>
            {days.map((d) => (
              <th
                key={d.id}
                className="border border-black/20 bg-black/5 p-2 text-left font-medium"
              >
                {d.name || `Día ${d.day_index}`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {usedSlots.map((slot) => (
            <tr key={slot.key} className="break-inside-avoid">
              <th className="border border-black/20 bg-black/5 p-2 text-left align-top font-medium">
                {slot.label}
              </th>
              {days.map((d) => (
                <td
                  key={d.id}
                  className="border border-black/20 p-2 align-top"
                >
                  {mealsOf(d.id, slot.key).map((m) => {
                    const recipe = m.recipe_id
                      ? recipeById.get(m.recipe_id)
                      : null;
                    if (!recipe) {
                      return m.free_text ? (
                        <p key={m.id}>{m.free_text}</p>
                      ) : null;
                    }
                    const macros = recipeMacros(recipe, ingredients, foods);
                    return (
                      <div key={m.id} className="mb-1.5 last:mb-0">
                        <p className="font-medium">{recipe.name}</p>
                        <p className="opacity-60">
                          {Math.round(macros.kcal)} kcal · P{" "}
                          {Math.round(macros.protein_g)} · H{" "}
                          {Math.round(macros.carbs_g)} · G{" "}
                          {Math.round(macros.fat_g)}
                        </p>
                      </div>
                    );
                  })}
                </td>
              ))}
            </tr>
          ))}
          <tr className="break-inside-avoid">
            <th className="border border-black/20 bg-black/5 p-2 text-left font-medium">
              Total día
            </th>
            {days.map((d) => {
              const total = dayMacros(
                meals.filter((m) => m.day_id === d.id),
                recipeById,
                ingredients,
                foods
              );
              return (
                // kcal y macros en dos líneas fijas: en una sola, la columna
                // más larga parte el renglón por donde le toca y queda sucio
                <td key={d.id} className="border border-black/20 p-2">
                  <p className="font-medium">{Math.round(total.kcal)} kcal</p>
                  <p className="opacity-70">
                    P {Math.round(total.protein_g)} · H{" "}
                    {Math.round(total.carbs_g)} · G {Math.round(total.fat_g)}
                  </p>
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>

      {/* Las recetas van una sola vez, no repetidas en cada día que aparecen:
          en la rejilla no caben los gramos sin volverla ilegible. */}
      {usedRecipes.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold">Recetas y raciones</h2>
          <div className="columns-3 gap-6 text-[11px] leading-snug">
            {usedRecipes.map((recipe) => {
              const macros = recipeMacros(recipe, ingredients, foods);
              return (
                <div
                  key={recipe.id}
                  className="mb-4 break-inside-avoid-column"
                >
                  <p className="font-medium">{recipe.name}</p>
                  <ul className="opacity-80">
                    {ingredients
                      .filter((i) => i.recipe_id === recipe.id)
                      .map((i) => {
                        const food = foods.get(i.food_id);
                        if (!food) return null;
                        const grams =
                          Number(i.grams) / Math.max(1, recipe.servings);
                        return (
                          <li key={i.id}>
                            {food.name} — {fmtGrams(grams)}
                          </li>
                        );
                      })}
                  </ul>
                  {recipe.preparation && (
                    <p className="mt-1 whitespace-pre-line opacity-70">
                      {recipe.preparation}
                    </p>
                  )}
                  <p className="opacity-60">
                    {Math.round(macros.kcal)} kcal · P{" "}
                    {Math.round(macros.protein_g)} · H{" "}
                    {Math.round(macros.carbs_g)} · G {Math.round(macros.fat_g)}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {p.notes && (
        <p className="text-[11px] opacity-70 print:hidden">{p.notes}</p>
      )}
      <p className="text-center text-[10px] opacity-50">{branding.name}</p>
    </main>
  );
}
