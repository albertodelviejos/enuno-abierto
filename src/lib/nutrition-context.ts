import type { SessionClient } from "@/lib/supabase/app-database";
import { must } from "@/lib/supabase/must";

// Nombre de la métrica de peso en el catálogo base (seed de metric_defs).
// El coach puede tener métricas propias; nos quedamos con la que se llama así,
// sea del catálogo base (account_id null) o suya. Si no existe, el peso queda
// a null y Nutri AI pedirá que se registre en vez de inventárselo. Un fallo de la base
// lanza: tomarlo por «no hay peso» haría que Nutri AI pidiera un dato que sí existe.
const WEIGHT_METRIC = "Peso corporal";

export async function latestWeightKg(
  supabase: SessionClient,
  clientId: string
): Promise<number | null> {
  const defs = must(
    await supabase.from("metric_defs").select("id").eq("name", WEIGHT_METRIC),
    "latestWeightKg metric_defs"
  );
  const ids = defs.map((d) => d.id);
  if (!ids.length) return null;

  const data = must(
    await supabase
      .from("client_metrics")
      .select("value, date")
      .eq("client_id", clientId)
      .in("metric_id", ids)
      .order("date", { ascending: false })
      .limit(1)
      .maybeSingle(),
    "latestWeightKg client_metrics"
  );
  const value = data?.value;
  return value != null ? Number(value) : null;
}

export type ClientNutritionContext = {
  full_name: string;
  objective: string;
  anamnesis: string;
  sex: string | null;
  birth_date: string | null;
  height_cm: number | null;
  activity_level: string | null;
  food_restrictions: string;
  food_preferences: string;
  weightKg: number | null;
};

// Ficha del cliente tal y como la necesita Nutri AI: datos del perfil + el
// último peso registrado. Devuelve null si el cliente no existe o la RLS lo
// oculta (el coach solo ve los suyos); lanza si falla la base.
export async function clientNutritionContext(
  supabase: SessionClient,
  clientId: string
): Promise<ClientNutritionContext | null> {
  const client = must(
    await supabase
      .from("clients")
      .select(
        // la anamnesis está en client_internal (lib/client-internal)
        "full_name, objective, sex, birth_date, height_cm, activity_level, food_restrictions, food_preferences, client_internal(anamnesis)"
      )
      .eq("id", clientId)
      .maybeSingle(),
    "clientNutritionContext"
  );
  if (!client) return null;
  const weightKg = await latestWeightKg(supabase, clientId);
  const { client_internal: internal, ...profile } = client;
  return { ...profile, anamnesis: internal?.anamnesis ?? "", weightKg };
}
