import { NutricionSection } from "@/components/nutricion-section";
import { PerfilNutricional } from "@/components/perfil-nutricional";
import { createClient } from "@/lib/supabase/server";
import { latestWeightKg } from "@/lib/nutrition-context";
import { getClientHeader } from "@/lib/client-detail";

export default async function ClienteNutricionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { c } = await getClientHeader(id);
  const supabase = await createClient();

  const [{ data: templates }, { data: assigned }, weightKg] = await Promise.all([
    supabase.from("meal_plans").select("*").is("client_id", null).order("name"),
    supabase
      .from("meal_plans")
      .select("*")
      .eq("client_id", id)
      .order("created_at", { ascending: false }),
    latestWeightKg(supabase, id),
  ]);

  return (
    <div className="space-y-6">
      <NutricionSection
        clientId={id}
        templates={templates ?? []}
        assigned={assigned ?? []}
      />
      <PerfilNutricional client={c} weightKg={weightKg} />
    </div>
  );
}
