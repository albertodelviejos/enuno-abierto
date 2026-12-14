import { TrainingSection } from "@/components/training-section";
import { createClient } from "@/lib/supabase/server";
import type { ClientSession, Program } from "@/lib/types";

export default async function ClienteEntrenamientoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: programs }, { data: assignments }, { data: sessions }] =
    await Promise.all([
      supabase
        .from("programs")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase.from("client_programs").select("*").eq("client_id", id),
      supabase
        .from("client_sessions")
        .select("*")
        .eq("client_id", id)
        .order("date"),
    ]);

  return (
    <TrainingSection
      clientId={id}
      programs={(programs as Program[]) ?? []}
      assignments={assignments ?? []}
      sessions={(sessions as ClientSession[]) ?? []}
    />
  );
}
