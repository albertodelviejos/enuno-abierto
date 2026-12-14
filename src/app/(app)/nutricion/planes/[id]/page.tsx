import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import Link from "next/link";
import type {
  Meal,
} from "@/lib/types";
import { MealPlanEditor } from "@/components/meal-plan-editor";
import { foodsByIds } from "@/lib/foods";
import { Printer } from "lucide-react";


export default async function PlanNutricionalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: plan } = await supabase
    .from("meal_plans")
    .select("*")
    .eq("id", id)
    .single();
  if (!plan) notFound();

  const { data: days } = await supabase
    .from("meal_plan_days")
    .select("*")
    .eq("plan_id", id)
    .order("day_index");
  const dayIds = (days ?? []).map((d) => d.id);
  const { data: meals } = dayIds.length
    ? await supabase.from("meals").select("*").in("day_id", dayIds)
    : { data: [] };
  const mealIds = ((meals as Meal[]) ?? []).map((m) => m.id);

  const [
    { data: alternatives },
    { data: recipes },
    { data: ingredients },
    { data: client },
  ] = await Promise.all([
    mealIds.length
      ? supabase.from("meal_alternatives").select("*").in("meal_id", mealIds)
      : Promise.resolve({ data: [] }),
    supabase.from("recipes").select("*").order("name"),
    supabase.from("recipe_ingredients").select("*"),
    plan.client_id
      ? supabase
          .from("clients")
          .select("full_name")
          .eq("id", plan.client_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const ingredientRows = ingredients ?? [];
  // para las macros basta con los alimentos que usan las recetas, no la tabla entera
  const foods = await foodsByIds(
    supabase,
    ingredientRows.map((i) => i.food_id)
  );

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center justify-between">
        <Link href="/nutricion" className="text-sm opacity-60 hover:opacity-100">
          ← Nutrición
        </Link>
        <Link
          href={`/nutricion/planes/${id}/imprimir`}
          target="_blank"
          className="rounded-lg border border-border px-3 py-1.5 text-sm"
        >
          <Printer className="inline h-4 w-4 shrink-0 align-[-3px]" aria-hidden="true" /> Menú para imprimir
        </Link>
      </div>
      <MealPlanEditor
        plan={plan}
        days={days ?? []}
        meals={(meals as Meal[]) ?? []}
        alternatives={alternatives ?? []}
        recipes={recipes ?? []}
        ingredients={ingredientRows}
        foods={foods}
        clientName={client?.full_name ?? null}
      />
    </div>
  );
}
