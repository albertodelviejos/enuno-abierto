import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import Link from "next/link";
import type {
  AppForm,
  Program,
  ProgramSession,
} from "@/lib/types";
import { ProgramEditor } from "@/components/program-editor";
import { WeekMessagesEditor } from "@/components/week-messages-editor";


export default async function ProgramaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const [
    { data: program },
    { data: sessions },
    { data: exercises },
    { data: cardios },
    { data: videos },
    { data: forms },
  ] = await Promise.all([
    supabase.from("programs").select("*").eq("id", id).single(),
    supabase
      .from("program_sessions")
      .select("*")
      .eq("program_id", id)
      .order("week")
      .order("weekday"),
    supabase.from("exercises").select("*").order("name"),
    // catálogos para las tareas del día
    supabase.from("cardio_templates").select("*").order("name"),
    supabase.from("video_sessions").select("*").order("title"),
    supabase.from("forms").select("*").eq("active", true).order("name"),
  ]);
  if (!program) notFound();

  return (
    <div className="space-y-4">
      <Link href="/biblioteca" className="text-sm opacity-60 hover:opacity-100">
        ← Biblioteca
      </Link>
      <ProgramEditor
        program={program as Program}
        sessions={(sessions as ProgramSession[]) ?? []}
        exercises={exercises ?? []}
        cardios={cardios ?? []}
        videos={videos ?? []}
        forms={(forms as AppForm[]) ?? []}
      />
      <WeekMessagesEditor program={program as Program} />
    </div>
  );
}
