import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { TeamTable } from "@/components/team-table";
import { TeamNewMember } from "@/components/team-new-member";
import { ImpersonationSection } from "@/components/impersonation-section";


export default async function EquipoPage() {
  const { user } = await requireStaff(["admin"]);
  const supabase = await createClient();

  const [{ data: members }, { data: audits }] = await Promise.all([
    supabase.from("profiles").select("*").order("created_at"),
    supabase
      .from("impersonations")
      .select("admin_id, target_id, created_at")
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">Equipo</h1>
        <p className="text-sm opacity-60">
          Da de alta aquí a tu equipo: la cuenta se crea ya vinculada a tu
          negocio y reciben por email su enlace de acceso.
        </p>
        <TeamNewMember />
        <TeamTable members={members ?? []} myId={user.id} />
      </div>



      <ImpersonationSection
        team={(members ?? []).filter((m) => m.id !== user.id)}
        audits={(
          audits ?? []
        ).map((a) => {
          const name = (id: string) =>
            (members ?? []).find((m) => m.id === id)?.full_name || "?";
          return { admin: name(a.admin_id), target: name(a.target_id), at: a.created_at };
        })}
      />
    </div>
  );
}
