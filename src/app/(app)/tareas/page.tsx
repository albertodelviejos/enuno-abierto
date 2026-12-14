import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { PersonalBoardForm } from "@/components/personal-board-form";
import { TasksManager } from "@/components/tasks-manager";


export default async function TareasPage() {
  const { user, role } = await requireStaff();
  const supabase = await createClient();

  const [{ data: board }, { data: tasks }, { data: team }] =
    await Promise.all([
      supabase
        .from("personal_boards")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("tasks")
        .select("*")
        .order("done_at", { ascending: true, nullsFirst: true })
        .order("due_date", { ascending: true, nullsFirst: false }),
      supabase.from("profiles").select("*").eq("active", true).order("full_name"),
    ]);

  return (
    <div className="max-w-3xl space-y-8">
      <h1 className="text-xl font-semibold">Tareas</h1>
      <PersonalBoardForm
        board={
          board ?? {
            user_id: user.id,
            focus_month: "",
            week_goals: "",
            day_targets: "",
            notes: "",
          }
        }
      />
      <TasksManager
        tasks={tasks ?? []}
        team={team ?? []}
        myId={user.id}
        myRole={role}
      />
    </div>
  );
}
