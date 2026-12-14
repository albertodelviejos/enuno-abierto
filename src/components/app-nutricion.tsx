"use client";

import { createClient } from "@/lib/supabase/client";
import { mutate } from "@/lib/supabase/must";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type {
  Food,
  Meal,
  MealAlternative,
  MealLog,
  MealPlan,
  MealPlanDay,
  Recipe,
  RecipeIngredient,
} from "@/lib/types";
import {
  SLOT_LABEL,
  SLOT_ORDER,
  dayMacros,
  fmtGrams,
  fmtMacros,
  foodsById,
  recipeMacros,
  shoppingList,
  todayDayIndex,
} from "@/lib/nutrition";
import { ShoppingCart } from "lucide-react";

export function AppNutricion({
  clientId,
  plan,
  days,
  meals,
  alternatives,
  recipes,
  ingredients,
  foods,
  logs,
  today,
}: {
  clientId: string;
  plan: MealPlan;
  days: MealPlanDay[];
  meals: Meal[];
  alternatives: MealAlternative[];
  recipes: Recipe[];
  ingredients: RecipeIngredient[];
  foods: Food[];
  logs: MealLog[]; // registros de hoy
  today: string; // yyyy-mm-dd
}) {
  const router = useRouter();
  const todayIndex = todayDayIndex(days.length);
  const [selected, setSelected] = useState(todayIndex);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showList, setShowList] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const foodMap = foodsById(foods);
  const recipeMap = new Map(recipes.map((r) => [r.id, r]));
  const day = days.find((d) => d.day_index === selected) ?? days[0];
  const dayMeals = meals
    .filter((m) => m.day_id === day?.id)
    .sort(
      (a, b) => SLOT_ORDER[a.slot] - SLOT_ORDER[b.slot] || a.position - b.position
    );
  const macros = dayMacros(dayMeals, recipeMap, ingredients, foodMap);
  const isToday = day?.day_index === todayIndex;
  const doneIds = new Set(logs.filter((l) => l.done).map((l) => l.meal_id));
  const doneCount = dayMeals.filter((m) => doneIds.has(m.id)).length;

  async function toggle(meal: Meal) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const log = logs.find((l) => l.meal_id === meal.id);
    const { error } = await mutate(
      log
        ? supabase.from("meal_logs").delete().eq("id", log.id)
        : supabase.from("meal_logs").insert({
            client_id: clientId,
            meal_id: meal.id,
            date: today,
          })
    );
    setBusy(false);
    if (error) return setError(error);
    router.refresh();
  }

  function RecipeDetail({ recipe }: { recipe: Recipe }) {
    const ings = ingredients
      .filter((i) => i.recipe_id === recipe.id)
      .sort((a, b) => a.position - b.position);
    return (
      <div className="space-y-2 pt-2 text-sm">
        {recipe.description && <p className="opacity-80">{recipe.description}</p>}
        {ings.length > 0 && (
          <ul className="space-y-0.5">
            {ings.map((i) => {
              const food = foodMap.get(i.food_id);
              if (!food) return null;
              return (
                <li key={i.id} className="flex justify-between">
                  <span>{food.name}</span>
                  <span className="opacity-60">
                    {fmtGrams(Number(i.grams) / Math.max(1, recipe.servings))}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {recipe.preparation && (
          <p className="whitespace-pre-line rounded-lg bg-surface p-2 text-xs opacity-80">
            {recipe.preparation}
          </p>
        )}
      </div>
    );
  }

  const listItems = showList
    ? shoppingList(days, meals, recipeMap, ingredients, foodMap)
    : [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-semibold">{plan.name}</h1>
        {plan.target_kcal && (
          <p className="text-sm opacity-60">
            Objetivo: {plan.target_kcal} kcal
            {plan.target_protein_g ? ` · P ${plan.target_protein_g}` : ""}
            {plan.target_carbs_g ? ` · H ${plan.target_carbs_g}` : ""}
            {plan.target_fat_g ? ` · G ${plan.target_fat_g}` : ""}
          </p>
        )}
        {plan.notes && <p className="pt-1 text-sm opacity-70">{plan.notes}</p>}
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {days.map((d) => (
          <button
            key={d.id}
            onClick={() => setSelected(d.day_index)}
            className={`shrink-0 rounded-full border px-3 py-1 text-sm ${
              d.day_index === selected
                ? "border-accent bg-accent-soft font-medium text-accent-strong"
                : "border-border  opacity-60"
            }`}
          >
            {d.name || `Día ${d.day_index}`}
            {d.day_index === todayIndex && " · hoy"}
          </button>
        ))}
      </div>

      <p className="text-sm opacity-70">
        {fmtMacros(macros)}
        {isToday && dayMeals.length > 0 && (
          <span> — {doneCount}/{dayMeals.length} comidas cumplidas hoy</span>
        )}
      </p>
      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="space-y-2">
        {dayMeals.map((meal) => {
          const recipe = meal.recipe_id ? recipeMap.get(meal.recipe_id) : null;
          const alts = alternatives
            .filter((a) => a.meal_id === meal.id)
            .sort((a, b) => a.position - b.position);
          const open = expanded === meal.id;
          return (
            <div
              key={meal.id}
              className="rounded-xl border border-border p-3"
            >
              <div className="flex items-start gap-3">
                {isToday && (
                  <input
                    type="checkbox"
                    checked={doneIds.has(meal.id)}
                    onChange={() => toggle(meal)}
                    disabled={busy}
                    className="mt-1 h-4 w-4"
                  />
                )}
                <button
                  onClick={() => setExpanded(open ? null : meal.id)}
                  className="flex-1 text-left"
                >
                  <p className="text-xs font-medium uppercase tracking-wide opacity-50">
                    {SLOT_LABEL[meal.slot]}
                  </p>
                  <p className="font-medium">
                    {recipe?.name || meal.free_text || "Comida libre"}
                  </p>
                  {recipe && (
                    <p className="text-xs opacity-60">
                      {fmtMacros(recipeMacros(recipe, ingredients, foodMap))}
                    </p>
                  )}
                  {meal.notes && (
                    <p className="text-xs opacity-70">{meal.notes}</p>
                  )}
                </button>
                <span className="text-xs opacity-40">{open ? "▲" : "▼"}</span>
              </div>

              {open && (
                <div className="pl-0">
                  {recipe && <RecipeDetail recipe={recipe} />}
                  {alts.length > 0 && (
                    <div className="space-y-2 pt-3">
                      <p className="text-xs font-medium uppercase tracking-wide opacity-50">
                        Alternativas
                      </p>
                      {alts.map((a) => {
                        const altRecipe = recipeMap.get(a.recipe_id);
                        if (!altRecipe) return null;
                        return (
                          <div
                            key={a.id}
                            className="rounded-lg border border-dashed border-border p-2"
                          >
                            <p className="text-sm font-medium">
                              ↺ {altRecipe.name}
                              {a.note && (
                                <span className="opacity-60"> — {a.note}</span>
                              )}
                            </p>
                            <p className="text-xs opacity-60">
                              {fmtMacros(
                                recipeMacros(altRecipe, ingredients, foodMap)
                              )}
                            </p>
                            <RecipeDetail recipe={altRecipe} />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {!dayMeals.length && (
          <p className="py-6 text-center text-sm opacity-60">
            Este día no tiene comidas planificadas.
          </p>
        )}
      </div>

      <button
        onClick={() => setShowList((s) => !s)}
        className="block w-full rounded-xl border border-dashed border-border p-3 text-center text-sm opacity-80 hover:opacity-100"
      >
        <ShoppingCart className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> {showList ? "Ocultar" : "Ver"} lista de la compra de la semana
      </button>
      {showList && (
        <div className="grid gap-1 text-sm">
          {listItems.map(({ food, grams }, i) => {
            const header =
              i === 0 || food.category !== listItems[i - 1].food.category;
            return (
              <div key={food.id}>
                {header && (
                  <p className="pt-2 text-xs font-medium uppercase tracking-wide opacity-50">
                    {food.category || "otros"}
                  </p>
                )}
                <div className="flex justify-between border-b border-border py-1">
                  <span>{food.name}</span>
                  <span className="opacity-70">{fmtGrams(grams)}</span>
                </div>
              </div>
            );
          })}
          {!listItems.length && (
            <p className="text-sm opacity-60">Tu plan aún no tiene recetas.</p>
          )}
        </div>
      )}
    </div>
  );
}
