import { createClient } from "@/lib/supabase/server";
import type { Exercise } from "@/lib/types";
import { ExercisesGrid } from "@/components/exercises-grid";
import { LibraryToolbar } from "@/components/library-toolbar";
import { LibraryPagination } from "@/components/library-pagination";

const POR_PAGINA = 48;

export default async function EjerciciosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; autor?: string; p?: string }>;
}) {
  const { q = "", autor = "", p = "1" } = await searchParams;
  const pagina = Math.max(1, Number(p) || 1);
  const supabase = await createClient();

  let query = supabase
    .from("exercises")
    .select(
      "id, name, video_url, thumbnail_url, tags, body_zone, muscle_group, equipment, technique, notes, author, source_ref, created_at",
      { count: "exact" }
    );
  if (q) query = query.ilike("name", `%${q}%`);
  if (autor) query = query.eq("author", autor);

  const [{ data, count }, { data: filasAutor }] = await Promise.all([
    query
      .order("name")
      .range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1),
    // solo la columna: es barata y da el desplegable de autores sin un RPC aparte
    supabase.from("exercises").select("author"),
  ]);

  const total = count ?? 0;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const autores = [
    ...new Set(
      (filasAutor ?? [])
        .map((f) => f.author)
        .filter(Boolean)
    ),
  ].sort((a, b) => a.localeCompare(b, "es"));

  return (
    <div className="space-y-4">
      <LibraryToolbar
        total={total}
        etiqueta={total === 1 ? "ejercicio" : "ejercicios"}
        autores={autores}
        pagina={pagina}
        paginas={paginas}
      />
      <ExercisesGrid exercises={((data as Exercise[]) ?? [])} />
      <LibraryPagination pagina={pagina} paginas={paginas} />
    </div>
  );
}
