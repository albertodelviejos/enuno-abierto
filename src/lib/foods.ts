import type { SessionClient } from "@/lib/supabase/app-database";
import type { Food } from "@/lib/types";

// La tabla foods no se baja entera: PostgREST corta a 1000 filas sin avisar, y con los
// importados de Open Food Facts crece sola. O se busca (searchFoods) o se piden los
// alimentos concretos que usan unas recetas (foodsByIds), que es lo único que hace
// falta para calcular macros.

// Lo que enseña la lista de alimentos de la biblioteca antes de pedir que se afine.
export const FOODS_PAGE = 80;

// Ids por petición en foodsByIds: la lista va en la URL y no conviene alargarla.
const IDS_PER_REQUEST = 200;

// Primeros `limit` alimentos cuyo nombre contiene el texto (sin distinguir mayúsculas),
// por nombre, y cuántos hay en total. Texto vacío = todos. Lo filtra search_foods()
// en la base, con el mismo criterio que el filtro que antes se hacía aquí.
export async function searchFoods(
  supabase: SessionClient,
  query: string,
  limit: number
) {
  const { data, count, error } = await supabase
    .rpc("search_foods", { p_query: query.trim() }, { count: "exact" })
    .order("name")
    .order("id")
    .range(0, limit - 1);
  return { items: (data as Food[] | null) ?? [], count: count ?? 0, error };
}

// Los alimentos con esos ids (los que usan unos ingredientes), en tandas. Una tanda
// fallida no tumba las demás (scripts/test-foods.mjs lo fija así), pero queda en el log:
// sin sus alimentos las macros de recetas y planes salen más bajas de lo que son.
export async function foodsByIds(
  supabase: SessionClient,
  ids: Iterable<number>
): Promise<Food[]> {
  const unique = [...new Set(ids)];
  const chunks: number[][] = [];
  for (let i = 0; i < unique.length; i += IDS_PER_REQUEST) {
    chunks.push(unique.slice(i, i + IDS_PER_REQUEST));
  }
  const results = await Promise.all(
    chunks.map((chunk) => supabase.from("foods").select("*").in("id", chunk))
  );
  for (const r of results) {
    if (r.error) console.error("foodsByIds: tanda sin cargar", r.error.message);
  }
  // Food estrecha `source` al CHECK de la columna, que el tipo generado no conoce
  return results.flatMap((r) => (r.data as Food[] | null) ?? []);
}

// Categorías en uso, ordenadas como antes (sort() de JS, no la collation de la base).
export async function foodCategories(supabase: SessionClient): Promise<string[]> {
  // solo alimenta el filtro de la biblioteca: si falla, se queda sin categorías
  const { data, error } = await supabase.rpc("food_categories");
  if (error) console.error("food_categories", error.message);
  return [...(data ?? [])].sort();
}
