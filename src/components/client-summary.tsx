import Link from "next/link";
import { Activity, ClipboardList, Dumbbell } from "lucide-react";
import { Panel } from "@/components/panel";
import { createClient } from "@/lib/supabase/server";
import { TZ } from "@/lib/crm";
import { weekDates, weeklyTraining } from "@/lib/client-summary";
import type { AppForm, ClientSession, FormRequest, FormSubmission } from "@/lib/types";

export async function ClientSummary({ clientId, forms, submissions, requests, formsError }: {
  clientId: string;
  forms: AppForm[];
  submissions: FormSubmission[];
  requests: FormRequest[];
  formsError: boolean;
}) {
  const { today, days } = weekDates(new Date(), TZ);
  const supabase = await createClient();
  const [sessionsResult, metricsResult, defsResult] = await Promise.all([
    supabase.from("client_sessions").select("date, status")
      .eq("client_id", clientId).gte("date", days[0]).lte("date", days[6]),
    supabase.from("client_metrics").select("id, metric_id, date, value")
      .eq("client_id", clientId).lte("date", today)
      .order("date", { ascending: false }).order("created_at", { ascending: false }).limit(3),
    supabase.from("metric_defs").select("id, name, unit"),
  ]);
  const sessions = (sessionsResult.data ?? []) as Pick<ClientSession, "date" | "status">[];
  const training = weeklyTraining(sessions, days, today);
  const checkinIds = new Set(forms.filter((f) => f.kind === "checkin").map((f) => f.id));
  const lastCheckin = submissions.filter((s) => checkinIds.has(s.form_id))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const pending = requests.filter((r) => !r.submitted_at && checkinIds.has(r.form_id)).length;
  const date = (value: string) => new Date(value).toLocaleDateString("es-ES", {
    timeZone: TZ, day: "numeric", month: "short", year: "numeric",
  });
  const linkCls = "text-xs text-accent-ink underline underline-offset-2";
  const weekdays = ["L", "M", "X", "J", "V", "S", "D"];

  return (
    <section aria-label="Resumen semanal" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">Esta semana</h2>
        <p className="text-xs text-muted">{date(days[0])} – {date(days[6])} · Madrid</p>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Panel icon={Dumbbell} title="Entrenamiento" actions={
          <Link className={linkCls} href={`/clientes/${clientId}/entrenamiento`}>Ver plan</Link>
        } bodyClassName="space-y-3">
          {sessionsResult.error ? <p className="text-sm text-muted">No se pudo cargar el entrenamiento.</p> : <>
            <p className="text-sm">
              {training.planned ? <><strong className="text-2xl tabular-nums">{training.completed}/{training.planned}</strong> sesiones completadas</>
                : "Sin sesiones programadas esta semana."}
            </p>
            <div className="grid grid-cols-7 gap-1">
              {days.map((day, index) => {
                const daily = sessions.filter((s) => s.date === day);
                const done = daily.filter((s) => s.status === "completada").length;
                const description = `${date(day)}: ${daily.length ? `${done} de ${daily.length} completadas` : "sin sesión"}`;
                return <div key={day} title={description} aria-label={description}
                  className={`rounded-lg border py-2 text-center text-xs ${daily.length && done === daily.length ? "border-success/30 bg-success-wash text-success-ink" : "border-border"} ${day === today ? "ring-1 ring-accent-ink" : ""}`}>
                  <span className="block">{weekdays[index]}</span>
                  <span className="mt-1 block tabular-nums">{daily.length ? `${done}/${daily.length}` : "—"}</span>
                </div>;
              })}
            </div>
            <p className="text-xs text-muted">
              {training.overdue} pendientes de días anteriores · {training.skipped} saltadas
            </p>
          </>}
        </Panel>
        <Panel icon={ClipboardList} title="Check-ins" actions={
          <Link className={linkCls} href={`/clientes/${clientId}/formularios`}>Ver entregas</Link>
        } bodyClassName="space-y-3">
          {formsError ? <p className="text-sm text-muted">No se pudieron cargar los check-ins.</p> : <>
            {lastCheckin ? <div>
              <p className="text-xs text-muted">Última entrega</p>
              <p className="mt-1 font-medium">{date(lastCheckin.created_at)}</p>
              <p className="text-sm text-muted">{forms.find((f) => f.id === lastCheckin.form_id)?.name}</p>
            </div> : <p className="text-sm text-muted">Sin check-ins recibidos.</p>}
            <p className="text-sm">{pending ? `${pending} solicitudes pendientes de respuesta` : "Sin solicitudes pendientes"}</p>
          </>}
        </Panel>
        <Panel icon={Activity} title="Métricas recientes" bodyClassName="space-y-3">
          {metricsResult.error || defsResult.error ? <p className="text-sm text-muted">No se pudieron cargar las métricas.</p>
            : !metricsResult.data?.length ? <p className="text-sm text-muted">Sin mediciones registradas.</p>
              : <ul className="divide-y divide-border">
                {metricsResult.data.map((metric) => {
                  const def = defsResult.data?.find((d) => d.id === metric.metric_id);
                  return <li key={metric.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0"><p className="text-sm break-words">{def?.name ?? "Métrica"}</p>
                      <p className="text-xs text-muted">{date(metric.date)}</p></div>
                    <p className="shrink-0 text-sm font-medium tabular-nums">{Number(metric.value).toLocaleString("es-ES")} {def?.unit}</p>
                  </li>;
                })}
              </ul>}
        </Panel>
      </div>
    </section>
  );
}
