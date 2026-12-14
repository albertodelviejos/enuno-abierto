import { createClient } from "@/lib/supabase/server";
import type { RoutineSummary } from "@/lib/types";
import { RoutinesGrid } from "@/components/routines-grid";
import { LibraryToolbar } from "@/components/library-toolbar";
import { LibraryPagination } from "@/components/library-pagination";

const POR_PAGINA = 30;

export default async function RutinasPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; autor?: string; p?: string }>;
}) {
  const { q = "", autor = "", p = "1" } = await searchParams;
  const pagina = Math.max(1, Number(p) || 1);
  const supabase = await createClient();

  // routine_summaries trae los recuentos hechos y NO el jsonb de bloques
  let query = supabase
    .from("routine_summaries")
    .select("*", { count: "exact" });
  if (q) query = query.ilike("name", `%${q}%`);
  if (autor) query = query.eq("author", autor);

  const [{ data, count }, { data: filasAutor }] = await Promise.all([
    query
      .order("created_at", { ascending: false })
      .range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1),
    supabase.from("routine_summaries").select("author"),
  ]);

  const total = count ?? 0;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const autores = [
    ...new Set(
      ((filasAutor as { author: string }[]) ?? [])
        .map((f) => f.author)
        .filter(Boolean)
    ),
  ].sort((a, b) => a.localeCompare(b, "es"));

  return (
    <div className="space-y-4">
      <LibraryToolbar
        total={total}
        etiqueta={total === 1 ? "rutina" : "rutinas"}
        autores={autores}
        pagina={pagina}
        paginas={paginas}
      />
      <RoutinesGrid routines={((data as RoutineSummary[]) ?? [])} />
      <LibraryPagination pagina={pagina} paginas={paginas} />
    </div>
  );
}
