"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import type { Food, Recipe, RecipeIngredient } from "@/lib/types";
import { foodsById, fmtMacros, recipeMacros } from "@/lib/nutrition";

const inputCls =
  "rounded-lg border border-border bg-transparent px-3 py-1.5 text-sm outline-none";

export function RecipesList({
  recipes,
  ingredients,
  foods,
}: {
  recipes: Recipe[];
  ingredients: RecipeIngredient[];
  foods: Food[];
}) {
  const router = useRouter();
  const [fields, setFields] = useState({ name: "", tags: "" });
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const foodMap = foodsById(foods);

  const filtered = query.trim()
    ? recipes.filter((r) =>
        `${r.name} ${r.tags}`.toLowerCase().includes(query.trim().toLowerCase())
      )
    : recipes;

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const { data, error } = await createClient()
      .from("recipes")
      .insert({ name: fields.name, tags: fields.tags })
      .select("id")
      .single();
    if (error) {
      setError(error.message);
      return;
    }
    router.push(`/nutricion/recetas/${data.id}`);
  }

  async function duplicate(r: Recipe) {
    setError(null);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("recipes")
      .insert({
        name: `${r.name} (copia)`,
        description: r.description,
        preparation: r.preparation,
        tags: r.tags,
        servings: r.servings,
      })
      .select("id")
      .single();
    if (error) {
      setError(error.message);
      return;
    }
    const rows = ingredients
      .filter((i) => i.recipe_id === r.id)
      .map((i) => ({
        recipe_id: data.id,
        food_id: i.food_id,
        grams: i.grams,
        note: i.note,
        position: i.position,
      }));
    if (rows.length) {
      const { error: ingredientsError } = await supabase.from("recipe_ingredients").insert(rows);
      if (ingredientsError) {
        // la copia existe pero sin ingredientes: se dice en vez de abrirla vacía
        setError("La copia se ha creado, pero sin sus ingredientes. Ábrela y añádelos.");
        router.refresh();
        return;
      }
    }
    router.push(`/nutricion/recetas/${data.id}`);
  }

  async function remove(id: string) {
    setError(null);
    const { error } = await createClient().from("recipes").delete().eq("id", id);
    if (error) setError("No se pudo borrar (se usa como alternativa en algún plan).");
    router.refresh();
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-medium">Recetas</h2>
        <p className="text-sm opacity-60">
          Platos con ingredientes, macros calculadas y preparación; se usan en
          los planes nutricionales.
        </p>
      </div>

      <form onSubmit={create} className="flex flex-wrap gap-2">
        <input
          required
          placeholder="Nombre (p. ej. Pollo con arroz)"
          value={fields.name}
          onChange={(e) => setFields((f) => ({ ...f, name: e.target.value }))}
          className={`${inputCls} flex-1 min-w-52`}
        />
        <input
          placeholder="Etiquetas (alta proteína, veggie…)"
          value={fields.tags}
          onChange={(e) => setFields((f) => ({ ...f, tags: e.target.value }))}
          className={`${inputCls} w-52`}
        />
        <button
          type="submit"
          className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
        >
          Crear y editar
        </button>
      </form>
      {error && <p className="text-sm text-danger">{error}</p>}

      {recipes.length > 8 && (
        <input
          placeholder={`Filtrar ${recipes.length} recetas…`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className={`${inputCls} w-full`}
        />
      )}

      <div className="grid gap-1.5">
        {filtered.map((r) => (
          <div
            key={r.id}
            className="flex items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm"
          >
            <Link
              href={`/nutricion/recetas/${r.id}`}
              className="flex-1 hover:underline"
            >
              <span className="font-medium">{r.name}</span>
              <span className="opacity-60">
                {" "}
                · {fmtMacros(recipeMacros(r, ingredients, foodMap))}
                {r.tags && ` · ${r.tags}`}
              </span>
            </Link>
            <button
              onClick={() => duplicate(r)}
              className="text-xs opacity-40 hover:opacity-100"
            >
              Duplicar
            </button>
            <button
              onClick={() => remove(r.id)}
              className="text-xs opacity-40 hover:opacity-100"
            >
              Eliminar
            </button>
          </div>
        ))}
        {!filtered.length && (
          <p className="text-sm opacity-60">Aún no hay recetas.</p>
        )}
      </div>
    </section>
  );
}
