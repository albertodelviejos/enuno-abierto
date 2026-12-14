import { cache } from "react";
import { localToday } from "@/lib/dates";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/supabase/must";
import { requireStaff } from "@/lib/auth";
import { paymentTracking, planModes } from "@/lib/crm";
import { withInternal } from "@/lib/client-internal";
import type {
  AppForm,
  Client,
  ClientGoal,
  FormSubmission,
  PlanCheckpoint,
} from "@/lib/types";

/**
 * Lo que necesita la cabecera de la ficha, que se pinta en todas las pestañas.
 *
 * Va envuelto en `cache()` de React: el layout y la página de la pestaña lo
 * llaman los dos y las consultas se hacen una sola vez por petición. Sin esto,
 * partir la página en pestañas duplicaría cada consulta.
 *
 * Todo va con must(): de aquí salen los avisos de la cabecera («No ha pagado el
 * programa», «sin estructura de seguimiento»…) y si una consulta falla y se lee como
 * vacía el aviso es falso. Mejor el error.tsx de la ficha que un aviso inventado.
 */
export const getClientHeader = cache(async (id: string) => {
  const supabase = await createClient();

  // requireStaff(): cualquier rol del equipo. Reutiliza el usuario y el perfil que ya
  // leyó el layout del panel (getMe() con cache)
  const [clientResult, staff, coachesResult, plansResult, optionsResult] =
    await Promise.all([
      // maybeSingle: sin fila (o fuera de la RLS) es 404; un fallo de la base, no.
      // Las notas, la anamnesis y el semáforo están en client_internal (lib/client-internal)
      supabase.from("clients").select("*, client_internal(*)").eq("id", id).maybeSingle(),
      requireStaff(),
      supabase.from("profiles").select("*").eq("role", "coach").order("full_name"),
      supabase.from("plans").select("*").order("name"),
      supabase.from("plan_payment_options").select("*").order("created_at"),
    ]);
  const client = must(clientResult, "ficha clients");
  const me = staff.profile;
  const coaches = must(coachesResult, "ficha coaches");
  const plans = must(plansResult, "ficha plans");
  const planOptions = must(optionsResult, "ficha plan_payment_options");

  if (!client) notFound();
  const c = withInternal(client) as Client;

  const [paymentsResult, checkpointsResult, checkinsResult, goalsResult] =
    await Promise.all([
      supabase
        .from("payments")
        .select(
          "id, program, plan_id, months, amount, kind, payment_mode, status, paid_at, created_at"
        )
        .or(`client_id.eq.${id}${c.lead_id ? `,lead_id.eq.${c.lead_id}` : ""}`)
        .order("created_at", { ascending: false }),
      c.plan_id
        ? supabase
            .from("plan_checkpoints")
            .select("*")
            .eq("plan_id", c.plan_id)
            .order("position")
        : Promise.resolve({ data: [] as PlanCheckpoint[], error: null }),
      supabase.from("client_checkins").select("*").eq("client_id", id),
      // progress_pct lo calcula la base: la misma definición que el semáforo. Es una
      // columna calculada (una función sobre la fila) y el generador de tipos no la
      // pone en la fila: overrideTypes dice qué llega.
      supabase
        .from("client_goals")
        .select("*, progress_pct")
        .eq("client_id", id)
        .order("created_at")
        .overrideTypes<ClientGoal[], { merge: false }>(),
    ]);

  const payments = must(paymentsResult, "ficha payments");
  const checkpoints = must(checkpointsResult, "ficha plan_checkpoints");
  const cks = must(checkinsResult, "ficha client_checkins");
  const goalsArr = must(goalsResult, "ficha client_goals");

  const plansArr = plans;
  const optionsArr = planOptions;
  const cps = checkpoints as PlanCheckpoint[];
  const isCoach = me?.role === "coach";
  const tracking = paymentTracking(c, plansArr, payments, optionsArr);

  const goalPcts = goalsArr
    .map((g) => g.progress_pct)
    .filter((p): p is number => p != null);
  const avgGoal = goalPcts.length
    ? Math.round(goalPcts.reduce((a, b) => a + b, 0) / goalPcts.length)
    : null;

  const today = localToday();
  const daysLeft = c.period_end
    ? Math.ceil((Date.parse(c.period_end) - Date.parse(today)) / 86_400_000)
    : null;

  const warnings: string[] = [];
  if (daysLeft != null && daysLeft < 0)
    warnings.push(
      tracking.fraccionado && (tracking.pending ?? 0) > 0
        ? `Plazo vencido hace ${-daysLeft} días`
        : `Periodo vencido hace ${-daysLeft} días — toca renovación`
    );
  if (c.programmed_until && c.programmed_until < today)
    warnings.push("Sin entrenamiento programado (venció el plan de entreno)");
  if (!c.plan_id) warnings.push("Sin programa de catálogo asignado");
  if (c.plan_id && cps.length === 0)
    warnings.push("El programa no tiene estructura de seguimiento");
  if (tracking.current && planModes(tracking.current).length === 0)
    warnings.push("El programa no tiene formas de pago configuradas");
  if (
    !isCoach &&
    c.status === "activo" &&
    c.payment_mode === "completo" &&
    (tracking.pending ?? 0) > 0
  )
    warnings.push(
      `No ha pagado el programa (pendiente ${Math.round(tracking.pending!)} €)`
    );

  return {
    c,
    me,
    isCoach,
    isAdmin: me?.role === "admin",
    coaches,
    plansArr,
    optionsArr,
    payments,
    cps,
    cks,
    goalsArr,
    tracking,
    avgGoal,
    daysLeft,
    warnings,
  };
});

/** Formularios y respuestas: los usan resumen, seguimiento y formularios. */
export const getClientForms = cache(async (id: string) => {
  const supabase = await createClient();
  const [{ data: allForms, error: formsError }, { data: allSubmissions, error: submissionsError }, { data: formRequests, error: requestsError }] =
    await Promise.all([
      supabase.from("forms").select("*"),
      supabase
        .from("form_submissions")
        .select("*")
        .eq("client_id", id)
        .order("created_at", { ascending: false }),
      supabase
        .from("form_requests")
        .select("*")
        .eq("client_id", id)
        .order("created_at", { ascending: false }),
    ]);

  const forms = (allForms as AppForm[]) ?? [];
  const submissions = (allSubmissions as FormSubmission[]) ?? [];
  const onbFormDef = forms.find((f) => f.kind === "onboarding") ?? null;

  return {
    forms,
    submissions,
    formsError: !!(formsError || submissionsError || requestsError),
    // el onboarding no es un check-in periódico: fuera de esa lista
    periodicSubmissions: submissions.filter((s) => s.form_id !== onbFormDef?.id),
    formRequests: formRequests ?? [],
  };
});

/** Valores de objetivos por control. Solo los pide la pestaña de seguimiento. */
export const getGoalValues = cache(async (id: string) => {
  const supabase = await createClient();
  // sin ellos el seguimiento pinta los objetivos sin medir: lanza en vez de vaciarlos
  return must(
    await supabase.from("checkin_goal_values").select("*").eq("client_id", id),
    "ficha checkin_goal_values"
  );
});
