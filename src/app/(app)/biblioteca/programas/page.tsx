import { createClient } from "@/lib/supabase/server";
import type { ProgramSummary } from "@/lib/types";
import { ProgramsGrid } from "@/components/programs-grid";
import { LibraryToolbar } from "@/components/library-toolbar";
import { LibraryPagination } from "@/components/library-pagination";

const POR_PAGINA = 30;

export default async function ProgramasPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; autor?: string; p?: string }>;
}) {
  const { q = "", autor = "", p = "1" } = await searchParams;
  const pagina = Math.max(1, Number(p) || 1);
  const supabase = await createClient();

  let query = supabase
    .from("program_summaries")
    .select("*", { count: "exact" });
  if (q) query = query.ilike("name", `%${q}%`);
  if (autor) query = query.eq("author", autor);

  const [{ data, count }, { data: filasAutor }, { data: clients }] =
    await Promise.all([
      query
        .order("created_at", { ascending: false })
        .range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1),
      supabase.from("program_summaries").select("author"),
      supabase
        .from("clients")
        .select("id, full_name")
        .eq("status", "activo")
        .is("archived_at", null)
        .order("full_name"),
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
        etiqueta={total === 1 ? "programa" : "programas"}
        autores={autores}
        pagina={pagina}
        paginas={paginas}
      />
      <ProgramsGrid
        programs={((data as ProgramSummary[]) ?? [])}
        clients={clients ?? []}
      />
      <LibraryPagination pagina={pagina} paginas={paginas} />
    </div>
  );
}
