import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { MeetingsManager } from "@/components/meetings-manager";


export default async function ReunionesPage() {
  const { user, role } = await requireStaff();
  const supabase = await createClient();

  const [{ data: meetings }, { data: cases }, { data: team }, { data: clients }] =
    await Promise.all([
      supabase.from("meetings").select("*").order("date", { ascending: false }).limit(30),
      supabase.from("meeting_cases").select("*").order("id"),
      supabase.from("profiles").select("*").eq("active", true).order("full_name"),
      supabase
        .from("clients")
        .select("id, full_name")
        .is("archived_at", null)
        .order("full_name"),
    ]);

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-xl font-semibold">Reuniones</h1>
      <MeetingsManager
        meetings={meetings ?? []}
        cases={cases ?? []}
        team={team ?? []}
        clients={clients ?? []}
        isManager={role !== "coach"}
        myId={user.id}
      />
    </div>
  );
}
