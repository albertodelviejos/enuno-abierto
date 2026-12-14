import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { LandingsManager } from "@/components/landings-manager";

export default async function LandingsPage() {
  // editor de landing_config, que solo escribe el admin (RLS); pestaña solo de admin
  await requireStaff(["admin"]);
  const supabase = await createClient();
  const { data: landing } = await supabase
    .from("landing_config")
    .select("data")
    .maybeSingle();

  return (
    <div className="max-w-3xl space-y-10">
      <h1 className="text-xl font-semibold">Landings</h1>
      <LandingsManager data={(landing?.data as Record<string, string>) ?? {}} />
    </div>
  );
}
