"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type {
  Food,
  Meal,
  MealAlternative,
  MealPlan,
  MealPlanDay,
  MealSlot,
  Recipe,
  RecipeIngredient,
} from "@/lib/types";
import {
  MEAL_SLOTS,
  SLOT_LABEL,
  SLOT_ORDER,
  WEEKDAY_NAMES,
  dayMacros,
  fmtGrams,
  fmtMacros,
  foodsById,
  recipeMacros,
  shoppingList,
} from "@/lib/nutrition";
import { X } from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

export function MealPlanEditor({
  plan,
  days,
  meals,
  alternatives,
  recipes,
  ingredients,
  foods,
  clientName,
}: {
  plan: MealPlan;
  days: MealPlanDay[];
  meals: Meal[];
  alternatives: MealAlternative[];
  recipes: Recipe[];
  ingredients: RecipeIngredient[];
  foods: Food[];
  clientName: string | null;
}) {
  const router = useRouter();
  const [fields, setFields] = useState({
    name: plan.name,
    notes: plan.notes,
    target_kcal: plan.target_kcal ? String(plan.target_kcal) : "",
    target_protein_g: plan.target_protein_g ? String(plan.target_protein_g) : "",
    target_carbs_g: plan.target_carbs_g ? String(plan.target_carbs_g) : "",
    target_fat_g: plan.target_fat_g ? String(plan.target_fat_g) : "",
    active: plan.active,
  });
  const [newMeal, setNewMeal] = useState<Record<string, { slot: MealSlot; recipe_id: string }>>({});
  const [newAlt, setNewAlt] = useState<Record<string, { recipe_id: string; note: string }>>({});
  const [listScope, setListScope] = useState("plan"); // 'plan' | day id
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const foodMap = foodsById(foods);
  const recipeMap = new Map(recipes.map((r) => [r.id, r]));
  const sortedRecipes = [...recipes].sort((a, b) => a.name.localeCompare(b.name));

  function mealsOf(dayId: string) {
    return meals
      .filter((m) => m.day_id === dayId)
      .sort(
        (a, b) => SLOT_ORDER[a.slot] - SLOT_ORDER[b.slot] || a.position - b.position
      );
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await createClient()
      .from("meal_plans")
      .update({
        name: fields.name,
        notes: fields.notes,
        target_kcal: Number(fields.target_kcal) || null,
        target_protein_g: Number(fields.target_protein_g) || null,
        target_carbs_g: Number(fields.target_carbs_g) || null,
        target_fat_g: Number(fields.target_fat_g) || null,
        active: fields.active,
      })
      .eq("id", plan.id);
    if (error) {
      setError(error.message);
      return;
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    router.refresh();
  }

  async function addDay() {
    setError(null);
    const nextIndex = days.length
      ? Math.max(...days.map((d) => d.day_index)) + 1
      : 1;
    const { error } = await createClient().from("meal_plan_days").insert({
      plan_id: plan.id,
      day_index: nextIndex,
      name: WEEKDAY_NAMES[(nextIndex - 1) % 7],
    });
    if (error) setError(error.message);
    router.refresh();
  }

  async function renameDay(id: string, name: string) {
    await createClient().from("meal_plan_days").update({ name }).eq("id", id);
    router.refresh();
  }

  async function removeDay(id: string) {
    setError(null);
    await createClient().from("meal_plan_days").delete().eq("id", id);
    if (listScope === id) setListScope("plan");
    router.refresh();
  }

  async function addMeal(dayId: string) {
    const spec = newMeal[dayId];
    if (!spec?.recipe_id) return;
    setError(null);
    const position = mealsOf(dayId).filter((m) => m.slot === spec.slot).length;
    const { error } = await createClient().from("meals").insert({
      day_id: dayId,
      slot: spec.slot,
      position,
      recipe_id: spec.recipe_id,
    });
    if (error) {
      setError(error.message);
      return;
    }
    setNewMeal((s) => ({ ...s, [dayId]: { ...spec, recipe_id: "" } }));
    router.refresh();
  }

  async function changeMealRecipe(mealId: string, recipeId: string) {
    await createClient()
      .from("meals")
      .update({ recipe_id: recipeId || null })
      .eq("id", mealId);
    router.refresh();
  }

  async function removeMeal(mealId: string) {
    await createClient().from("meals").delete().eq("id", mealId);
    router.refresh();
  }

  async function addAlternative(mealId: string) {
    const spec = newAlt[mealId];
    if (!spec?.recipe_id) return;
    setError(null);
    const position = alternatives.filter((a) => a.meal_id === mealId).length;
    const { error } = await createClient().from("meal_alternatives").insert({
      meal_id: mealId,
      recipe_id: spec.recipe_id,
      note: spec.note,
      position,
    });
    if (error) {
      setError(error.message);
      return;
    }
    setNewAlt((s) => ({ ...s, [mealId]: { recipe_id: "", note: "" } }));
    router.refresh();
  }

  async function removeAlternative(id: number) {
    await createClient().from("meal_alternatives").delete().eq("id", id);
    router.refresh();
  }

  const listDays = listScope === "plan" ? days : days.filter((d) => d.id === listScope);
  const items = shoppingList(listDays, meals, recipeMap, ingredients, foodMap);

  return (
    <div className="space-y-8">
      {/* Datos del plan y objetivo */}
      <form onSubmit={save} className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            required
            value={fields.name}
            onChange={(e) => setFields((f) => ({ ...f, name: e.target.value }))}
            className={`${inputCls} flex-1 min-w-52 font-medium`}
          />
          <span className="rounded-full border border-border  px-2.5 py-1 text-xs opacity-70">
            {clientName ?? "Plantilla"}
          </span>
          <label className="flex items-center gap-1.5 text-sm opacity-80">
            <input
              type="checkbox"
              checked={fields.active}
              onChange={(e) =>
                setFields((f) => ({ ...f, active: e.target.checked }))
              }
            />
            Activo
          </label>
          {clientName && !fields.active && (
            <span className="text-xs opacity-60">
              Borrador: el cliente no lo verá hasta que lo actives y guardes.
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="opacity-60">Objetivo diario:</span>
          {(
            [
              ["target_kcal", "kcal"],
              ["target_protein_g", "Proteína (g)"],
              ["target_carbs_g", "Hidratos (g)"],
              ["target_fat_g", "Grasa (g)"],
            ] as const
          ).map(([key, label]) => (
            <input
              key={key}
              type="number"
              min="0"
              placeholder={label}
              value={fields[key]}
              onChange={(e) =>
                setFields((f) => ({ ...f, [key]: e.target.value }))
              }
              className={`${inputCls} w-28`}
            />
          ))}
        </div>
        <textarea
          placeholder="Notas para el cliente (horarios, hidratación…)"
          rows={2}
          value={fields.notes}
          onChange={(e) => setFields((f) => ({ ...f, notes: e.target.value }))}
          className={`${inputCls} w-full`}
        />
        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
          >
            Guardar
          </button>
          {saved && <span className="text-sm opacity-60">Guardado ✓</span>}
          {error && <p className="text-sm text-danger">{error}</p>}
        </div>
      </form>

      {/* Días y comidas */}
      <section className="space-y-4">
        {days.map((day) => {
          const dayMeals = mealsOf(day.id);
          const macros = dayMacros(dayMeals, recipeMap, ingredients, foodMap);
          const spec = newMeal[day.id] ?? { slot: "desayuno" as MealSlot, recipe_id: "" };
          return (
            <div
              key={day.id}
              className="space-y-2 rounded-xl border border-border p-3"
            >
              <div className="flex items-center gap-2">
                <span className="text-xs opacity-50">Día {day.day_index}</span>
                <input
                  defaultValue={day.name}
                  placeholder="Nombre del día"
                  onBlur={(e) => {
                    if (e.target.value !== day.name)
                      renameDay(day.id, e.target.value);
                  }}
                  className={`${inputCls} flex-1 min-w-32`}
                />
                <span className="text-xs opacity-60">
                  {fmtMacros(macros)}
                  {plan.target_kcal || fields.target_kcal
                    ? ` / objetivo ${fields.target_kcal || plan.target_kcal} kcal`
                    : ""}
                </span>
                <button
                  onClick={() => removeDay(day.id)}
                  className="text-xs opacity-40 hover:opacity-100"
                >
                  <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
                </button>
              </div>

              {dayMeals.map((meal) => {
                const recipe = meal.recipe_id ? recipeMap.get(meal.recipe_id) : null;
                const alts = alternatives
                  .filter((a) => a.meal_id === meal.id)
                  .sort((a, b) => a.position - b.position);
                const altSpec = newAlt[meal.id] ?? { recipe_id: "", note: "" };
                return (
                  <div
                    key={meal.id}
                    className="space-y-1.5 rounded-lg border border-border px-3 py-2 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-28 shrink-0 text-xs font-medium uppercase tracking-wide opacity-60">
                        {SLOT_LABEL[meal.slot]}
                      </span>
                      <select
                        value={meal.recipe_id ?? ""}
                        onChange={(e) => changeMealRecipe(meal.id, e.target.value)}
                        className={`${inputCls} flex-1`}
                      >
                        <option value="">— sin receta —</option>
                        {sortedRecipes.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                      {recipe && (
                        <span className="hidden text-xs opacity-50 sm:block">
                          {fmtMacros(recipeMacros(recipe, ingredients, foodMap))}
                        </span>
                      )}
                      <button
                        onClick={() => removeMeal(meal.id)}
                        className="text-xs opacity-40 hover:opacity-100"
                      >
                        <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
                      </button>
                    </div>
                    {meal.free_text && !recipe && (
                      <p className="pl-28 text-xs opacity-70">{meal.free_text}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 pl-28">
                      {alts.map((a) => (
                        <span
                          key={a.id}
                          className="flex items-center gap-1.5 rounded-full border border-border  px-2 py-0.5 text-xs"
                        >
                          ↺ {recipeMap.get(a.recipe_id)?.name ?? "?"}
                          {a.note && <span className="opacity-50">({a.note})</span>}
                          <button
                            onClick={() => removeAlternative(a.id)}
                            className="opacity-40 hover:opacity-100"
                          >
                            <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
                          </button>
                        </span>
                      ))}
                      <select
                        value={altSpec.recipe_id}
                        onChange={(e) =>
                          setNewAlt((s) => ({
                            ...s,
                            [meal.id]: { ...altSpec, recipe_id: e.target.value },
                          }))
                        }
                        className={`${inputCls} !py-0.5 text-xs`}
                      >
                        <option value="">+ alternativa…</option>
                        {sortedRecipes
                          .filter((r) => r.id !== meal.recipe_id)
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                      </select>
                      {altSpec.recipe_id && (
                        <>
                          <input
                            placeholder="Motivo (sin lactosa…)"
                            value={altSpec.note}
                            onChange={(e) =>
                              setNewAlt((s) => ({
                                ...s,
                                [meal.id]: { ...altSpec, note: e.target.value },
                              }))
                            }
                            className={`${inputCls} !py-0.5 w-36 text-xs`}
                          />
                          <button
                            onClick={() => addAlternative(meal.id)}
                            className="rounded-button bg-action px-2 py-0.5 text-xs font-medium text-action-ink"
                          >
                            Añadir
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

              <div className="flex flex-wrap gap-2">
                <select
                  value={spec.slot}
                  onChange={(e) =>
                    setNewMeal((s) => ({
                      ...s,
                      [day.id]: { ...spec, slot: e.target.value as MealSlot },
                    }))
                  }
                  className={inputCls}
                >
                  {MEAL_SLOTS.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <select
                  value={spec.recipe_id}
                  onChange={(e) =>
                    setNewMeal((s) => ({
                      ...s,
                      [day.id]: { ...spec, recipe_id: e.target.value },
                    }))
                  }
                  className={`${inputCls} flex-1 min-w-44`}
                >
                  <option value="">Elige receta…</option>
                  {sortedRecipes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => addMeal(day.id)}
                  disabled={!spec.recipe_id}
                  className="rounded-button border border-border px-3 py-1.5 text-sm disabled:opacity-40"
                >
                  + Comida
                </button>
              </div>
            </div>
          );
        })}
        <button
          onClick={addDay}
          className="rounded-button border border-dashed border-border px-3 py-1.5 text-sm opacity-80 hover:opacity-100"
        >
          + Añadir día
        </button>
      </section>

      {/* Lista de la compra */}
      <section className="space-y-3">
        <div className="flex items-center gap-3">
          <h2 className="font-medium">Lista de la compra</h2>
          <select
            value={listScope}
            onChange={(e) => setListScope(e.target.value)}
            className={inputCls}
          >
            <option value="plan">Todo el plan</option>
            {days.map((d) => (
              <option key={d.id} value={d.id}>
                Día {d.day_index}
                {d.name ? ` — ${d.name}` : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1 text-sm">
          {items.map(({ food, grams }, i) => {
            const header = i === 0 || food.category !== items[i - 1].food.category;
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
          {!items.length && (
            <p className="text-sm opacity-60">
              Añade comidas con receta para generar la lista.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
