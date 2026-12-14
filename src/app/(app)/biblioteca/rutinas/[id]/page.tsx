import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import Link from "next/link";
import type { Program, RoutineTemplate } from "@/lib/types";
import { RoutineEditor } from "@/components/routine-editor";


export default async function RutinaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: routine }, { data: exercises }, { data: programs }, { data: clients }] =
    await Promise.all([
      supabase.from("routine_templates").select("*").eq("id", id).single(),
      supabase.from("exercises").select("*").order("name"),
      supabase.from("programs").select("*").order("name"),
      supabase
        .from("clients")
        .select("id, full_name")
        .eq("status", "activo")
        .is("archived_at", null)
        .order("full_name"),
    ]);
  if (!routine) notFound();

  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/biblioteca" className="text-sm opacity-60 hover:opacity-100">
        ← Biblioteca
      </Link>
      <RoutineEditor
        routine={routine as RoutineTemplate}
        exercises={exercises ?? []}
        programs={(programs as Program[]) ?? []}
        clients={clients ?? []}
      />
    </div>
  );
}
