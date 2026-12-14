import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { localToday } from "@/lib/dates";
import { CommunityFeed } from "@/components/community-feed";
import { CoursesManager } from "@/components/courses-manager";
import { TeamChat } from "@/components/team-chat";
import { Check, Trophy } from "lucide-react";


const eur0 = (n: number | null) => (n === null ? "—" : String(n));

export default async function ComunidadPage() {
  const { user } = await requireStaff();
  const supabase = await createClient();

  const today = localToday();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [
    { data: posts },
    { data: courses },
    { data: lessons },
    { data: team },
    { data: chat },
    { data: stats },
  ] = await Promise.all([
    supabase
      .from("community_posts")
      .select("*")
      .order("pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("courses").select("*").order("position").order("created_at"),
    supabase.from("course_lessons").select("*").order("position"),
    supabase.from("profiles").select("*").order("full_name"),
    supabase
      .from("chat_messages")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.rpc("group_stats", {
      p_from: monthStart,
      p_to: today,
    }),
  ]);

  const s = stats as {
    avg_rpe: number | null;
    avg_pain: number | null;
    completadas: number;
    leaderboard: { nombre: string; completadas: number }[];
  } | null;

  return (
    <div className="max-w-3xl space-y-10">
      <h1 className="text-xl font-semibold">Comunidad</h1>

      {s && (
        <section className="space-y-2">
          <h2 className="font-medium">El grupo este mes</h2>
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="rounded-full border border-border  px-3 py-1">
              <Check className="inline h-4 w-4 align-[-3px] text-success" aria-hidden="true" /> {s.completadas} sesiones completadas
            </span>
            <span className="rounded-full border border-border  px-3 py-1">
              RPE medio: <b>{eur0(s.avg_rpe)}</b>
            </span>
            <span className="rounded-full border border-border  px-3 py-1">
              Dolor medio: <b>{eur0(s.avg_pain)}</b>
            </span>
          </div>
          {(s.leaderboard ?? []).length > 0 && (
            <div className="rounded-xl border border-border p-3 text-sm">
              <p className="mb-1 text-xs font-medium opacity-60">
                <Trophy className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Reto del mes — leaderboard
              </p>
              {s.leaderboard.map((l, i) => (
                <p key={l.nombre} className="text-xs">
                  {i + 1}. {l.nombre} —{" "}
                  {l.completadas} sesiones
                </p>
              ))}
            </div>
          )}
        </section>
      )}

      <CommunityFeed
        posts={posts ?? []}
        team={team ?? []}
        myId={user.id}
      />
      <CoursesManager
        courses={courses ?? []}
        lessons={lessons ?? []}
      />
      <TeamChat
        initial={(chat ?? []).reverse()}
        team={team ?? []}
        myId={user.id}
      />
    </div>
  );
}
