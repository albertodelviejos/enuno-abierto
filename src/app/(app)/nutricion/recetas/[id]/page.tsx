import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import Link from "next/link";
import { RecipeEditor } from "@/components/recipe-editor";
import { foodsByIds } from "@/lib/foods";


export default async function RecetaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: recipe }, { data: ingredients }] = await Promise.all([
    supabase.from("recipes").select("*").eq("id", id).single(),
    supabase
      .from("recipe_ingredients")
      .select("*")
      .eq("recipe_id", id)
      .order("position"),
  ]);
  if (!recipe) notFound();
  const ingredientRows = ingredients ?? [];
  // solo los alimentos de esta receta; el buscador de ingredientes pregunta a la base
  const foods = await foodsByIds(
    supabase,
    ingredientRows.map((i) => i.food_id)
  );

  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/nutricion" className="text-sm opacity-60 hover:opacity-100">
        ← Nutrición
      </Link>
      <RecipeEditor
        recipe={recipe}
        ingredients={ingredientRows}
        foods={foods}
      />
    </div>
  );
}
