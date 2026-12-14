"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Food, Recipe, RecipeIngredient } from "@/lib/types";
import { fmtMacros, foodMacros, foodsById, recipeMacros } from "@/lib/nutrition";
import { searchFoods } from "@/lib/foods";
import { X } from "lucide-react";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

export function RecipeEditor({
  recipe,
  ingredients,
  foods,
}: {
  recipe: Recipe;
  ingredients: RecipeIngredient[];
  // los alimentos de los ingredientes de la receta (para las macros), no la tabla
  foods: Food[];
}) {
  const router = useRouter();
  const [fields, setFields] = useState({
    name: recipe.name,
    tags: recipe.tags,
    servings: String(recipe.servings),
    description: recipe.description,
    preparation: recipe.preparation,
  });
  const [newIng, setNewIng] = useState({ query: "", grams: "" });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const foodMap = foodsById(foods);
  const macros = recipeMacros(recipe, ingredients, foodMap);

  // Buscador de ingredientes: los 6 primeros por nombre que contienen el texto. Lo
  // resuelve search_foods() en la base; la tabla entera no se baja.
  const [found, setFound] = useState<{ q: string; items: Food[] } | null>(null);
  const q = newIng.query.trim();
  useEffect(() => {
    if (!q) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      const r = await searchFoods(createClient(), q, 6);
      if (!cancelled && !r.error) setFound({ q, items: r.items });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q]);
  // solo los del texto actual: un botón de una búsqueda anterior añadiría otro alimento
  const matches = q && found?.q === q ? found.items : [];

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await createClient()
      .from("recipes")
      .update({
        name: fields.name,
        tags: fields.tags,
        servings: Math.max(1, Number(fields.servings) || 1),
        description: fields.description,
        preparation: fields.preparation,
      })
      .eq("id", recipe.id);
    if (error) {
      setError(error.message);
      return;
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    router.refresh();
  }

  async function addIngredient(food: Food) {
    setError(null);
    const grams = Number(newIng.grams) || 100;
    const { error } = await createClient().from("recipe_ingredients").insert({
      recipe_id: recipe.id,
      food_id: food.id,
      grams,
      position: ingredients.length,
    });
    if (error) {
      setError(error.message);
      return;
    }
    setNewIng({ query: "", grams: "" });
    router.refresh();
  }

  async function updateGrams(id: number, grams: number) {
    if (!(grams > 0)) return;
    await createClient().from("recipe_ingredients").update({ grams }).eq("id", id);
    router.refresh();
  }

  async function removeIngredient(id: number) {
    await createClient().from("recipe_ingredients").delete().eq("id", id);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <form onSubmit={save} className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <input
            required
            value={fields.name}
            onChange={(e) => setFields((f) => ({ ...f, name: e.target.value }))}
            className={`${inputCls} flex-1 min-w-52 font-medium`}
          />
          <input
            placeholder="Etiquetas"
            value={fields.tags}
            onChange={(e) => setFields((f) => ({ ...f, tags: e.target.value }))}
            className={`${inputCls} w-44`}
          />
          <label className="flex items-center gap-1.5 text-sm opacity-80">
            Raciones
            <input
              type="number"
              min="1"
              value={fields.servings}
              onChange={(e) =>
                setFields((f) => ({ ...f, servings: e.target.value }))
              }
              className={`${inputCls} w-16`}
            />
          </label>
        </div>
        <input
          placeholder="Descripción corta (opcional)"
          value={fields.description}
          onChange={(e) =>
            setFields((f) => ({ ...f, description: e.target.value }))
          }
          className={`${inputCls} w-full`}
        />
        <textarea
          placeholder="Preparación, paso a paso…"
          rows={4}
          value={fields.preparation}
          onChange={(e) =>
            setFields((f) => ({ ...f, preparation: e.target.value }))
          }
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
        </div>
      </form>

      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-medium">Ingredientes</h2>
          <span className="text-sm opacity-70">
            Por ración: {fmtMacros(macros)}
          </span>
        </div>

        <div className="grid gap-1.5">
          {ingredients.map((i) => {
            const food = foodMap.get(i.food_id);
            if (!food) return null;
            return (
              <div
                key={i.id}
                className="flex items-center gap-3 rounded-lg border border-border px-3 py-1.5 text-sm"
              >
                <span className="flex-1">
                  {food.name}
                  <span className="opacity-50">
                    {" "}
                    · {fmtMacros(foodMacros(food, Number(i.grams)))}
                  </span>
                </span>
                <input
                  type="number"
                  min="1"
                  defaultValue={Number(i.grams)}
                  onBlur={(e) => {
                    const v = Number(e.target.value);
                    if (v > 0 && v !== Number(i.grams)) updateGrams(i.id, v);
                  }}
                  className={`${inputCls} w-20 text-right`}
                />
                <span className="text-xs opacity-50">g</span>
                <button
                  onClick={() => removeIngredient(i.id)}
                  className="text-xs opacity-40 hover:opacity-100"
                >
                  <X className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" />
                </button>
              </div>
            );
          })}
          {!ingredients.length && (
            <p className="text-sm opacity-60">Añade el primer ingrediente.</p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex gap-2">
            <input
              placeholder="Buscar alimento…"
              value={newIng.query}
              onChange={(e) =>
                setNewIng((f) => ({ ...f, query: e.target.value }))
              }
              className={`${inputCls} flex-1`}
            />
            <input
              type="number"
              min="1"
              placeholder="g"
              value={newIng.grams}
              onChange={(e) =>
                setNewIng((f) => ({ ...f, grams: e.target.value }))
              }
              className={`${inputCls} w-20`}
            />
          </div>
          {matches.length > 0 && (
            <div className="grid gap-1">
              {matches.map((f) => (
                <button
                  key={f.id}
                  onClick={() => addIngredient(f)}
                  className="rounded-button border border-dashed border-border px-3 py-1.5 text-left text-sm hover:bg-hovered"
                >
                  {f.name}
                  <span className="opacity-50">
                    {" "}
                    · {Math.round(Number(f.kcal))} kcal/100 g — añadir{" "}
                    {Number(newIng.grams) || 100} g
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
      </section>
    </div>
  );
}
