import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { KpiCard } from "@/components/kpi-card";
import Link from "next/link";

const eur = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});
const num0 = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });

// Las cifras las calcula panel_kpis() en la base (migración 20261213202806): antes se
// bajaban todos los check-ins, objetivos y pagos y PostgREST los cortaba a 1000 filas.
// Aquí solo se presentan.
type CoachKpis = {
  activos: number;
  renov_pct: number | null;
  resultados: number | null;
  sat_programa: number | null;
  sat_coach: number | null;
};
type PanelKpis = {
  global: CoachKpis;
  per_coach: (CoachKpis & { coach_id: string | null; name: string })[];
  debtors: {
    id: string;
    name: string;
    program: string | null;
    pending: number;
    last_pending: string | null;
  }[];
  debtors_total: number;
};

// La lista de cobros pendientes enseña los de más importe; el contador, todos.
const DEBTORS_LIMIT = 100;

const fmtNota = (v: number | null) =>
  v == null ? "—" : `${(Math.round(v * 10) / 10).toLocaleString("es-ES")}/10`;

function KpisError() {
  return (
    <p className="text-xs text-danger">
      No se han podido calcular los indicadores. Vuelve a cargar la página en un rato.
    </p>
  );
}

const dateLabel = () => {
  const s = new Date().toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

function PanelHeader({ name, period }: { name: string; period?: string }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-[13px] font-medium text-foreground/45">{dateLabel()}</p>
        <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">
          Hola, {name}
        </h1>
      </div>
      {period && (
        <span className="rounded-full border border-border px-3 py-1 text-xs font-medium text-foreground/60">
          {period}
        </span>
      )}
    </header>
  );
}

// value + unidad separados para KpiCard (la unidad va atenuada)
const pctParts = (v: number | null) =>
  v == null ? { value: "—" } : { value: String(v), unit: "%" };
const notaParts = (v: number | null) =>
  v == null
    ? { value: "—" }
    : { value: (Math.round(v * 10) / 10).toLocaleString("es-ES"), unit: "/10" };

// Celda de % con mini-barra (dato real; no se pinta si es null)
function Pct({ value }: { value: number | null }) {
  if (value == null)
    return <span className="tabular-nums text-foreground/35">—</span>;
  return (
    <span className="inline-flex items-center justify-end gap-2">
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-border/60">
        <span
          className="block h-full rounded-full bg-accent"
          style={{ width: `${value}%` }}
        />
      </span>
      <span className="w-9 text-right tabular-nums">{value}%</span>
    </span>
  );
}

const thBase =
  "px-4 py-2.5 font-medium text-[11px] uppercase tracking-wide text-foreground/50";
const tdBase = "px-4 py-2.5";

export default async function PanelPage() {
  // sin el rol no se sabe qué panel toca (y uno de comercial no es uno vacío): si falla
  // la base, requireStaff() lanza; sin perfil no llega aquí
  const { profile } = await requireStaff();
  const supabase = await createClient();

  const name = profile?.full_name || "compañero";

  if (profile?.role === "coach") {
    // la RLS limita panel_kpis() a los clientes del coach
    const { data, error } = await supabase.rpc("panel_kpis");
    const k = error ? null : ((data as PanelKpis | null)?.global ?? null);

    return (
      <div className="space-y-8">
        <PanelHeader name={name} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <KpiCard icon="users" label="Clientes activos" value={k ? String(k.activos) : "—"} />
          <KpiCard icon="renew" label="Renovación" {...pctParts(k?.renov_pct ?? null)} />
          <KpiCard icon="target" label="Resultados" {...pctParts(k?.resultados ?? null)} />
          <KpiCard icon="star" label="Sat. programa" {...notaParts(k?.sat_programa ?? null)} />
          <KpiCard icon="heart" label="Sat. coach" {...notaParts(k?.sat_coach ?? null)} />
        </div>
        {!k && <KpisError />}
        <p className="text-xs text-foreground/45">
          Renovación y satisfacción salen del seguimiento (puntos de renovación
          y notas 1-10, recogidas con el formulario de satisfacción); el
          progreso, de los objetivos medibles de tus clientes activos.
        </p>
      </div>
    );
  }

  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  // Si falla, «—» y el aviso, no ceros: «0 ventas hoy» es un dato, y falso.
  const { data, error: metricsError } = await supabase.rpc("commercial_metrics", {
    p_from: start.toISOString(),
    p_to: end.toISOString(),
  });
  if (metricsError) console.error("commercial_metrics", metricsError.message);
  const metric = (v: number | undefined) => (metricsError ? "—" : String(v ?? 0));
  const m = (data ?? {}) as {
    agendadas?: number;
    realizadas?: number;
    ventas?: number;
    facturacion?: number;
  };

  // KPIs de coaching (globales y por coach) y cobros pendientes — solo admin
  let coaching: {
    global: CoachKpis;
    perCoach: { key: string; name: string; k: CoachKpis }[];
  } | null = null;
  let debtors: PanelKpis["debtors"] = [];
  let debtorsTotal = 0;
  let kpisError = false;
  if (profile?.role === "admin") {
    const { data: panel, error } = await supabase.rpc("panel_kpis", {
      p_debtors_limit: DEBTORS_LIMIT,
    });
    const p = panel as PanelKpis | null;
    if (error || !p) {
      kpisError = true;
    } else {
      coaching = {
        global: p.global,
        perCoach: p.per_coach.map((row) => ({
          key: row.coach_id ?? "sin-coach",
          name: row.name,
          k: row,
        })),
      };
      debtors = p.debtors;
      debtorsTotal = p.debtors_total;
    }
  }

  return (
    <div className="space-y-8">
      <PanelHeader name={name} period="Hoy" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon="calendar" label="Agendas hoy" value={metric(m.agendadas)} />
        <KpiCard icon="phone" label="Llamadas hechas" value={metric(m.realizadas)} />
        <KpiCard icon="sale" label="Ventas del día" value={metric(m.ventas)} />
        <KpiCard
          icon="euro"
          label="Facturación del día"
          value={metricsError ? "—" : num0.format(m.facturacion ?? 0)}
          unit="€"
          hero
        />
      </div>

      {(kpisError || metricsError) && <KpisError />}

      {debtorsTotal > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-semibold tracking-tight">
              Cobros pendientes
            </h2>
            <span className="rounded-full bg-warning/12 px-2 py-0.5 text-xs font-semibold text-warning">
              {debtorsTotal}
            </span>
          </div>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="bg-surface">
                <tr className="text-left">
                  <th className={thBase}>Cliente</th>
                  <th className={thBase}>Programa</th>
                  <th className={`${thBase} text-right`}>Pendiente</th>
                  <th className={thBase}>Último link de pago</th>
                </tr>
              </thead>
              <tbody>
                {debtors.map((d) => (
                  <tr
                    key={d.id}
                    className="border-t border-border/70 transition-colors hover:bg-surface/60"
                  >
                    <td className={`${tdBase} font-medium`}>
                      <Link
                        href={`/clientes/${d.id}`}
                        className="hover:text-accent"
                      >
                        {d.name}
                      </Link>
                    </td>
                    <td className={`${tdBase} text-foreground/60`}>
                      {d.program || "—"}
                    </td>
                    <td
                      className={`${tdBase} text-right font-semibold tabular-nums text-warning`}
                    >
                      {eur.format(d.pending)}
                    </td>
                    <td className={`${tdBase} text-foreground/60`}>
                      {d.last_pending
                        ? `enviado el ${new Date(d.last_pending).toLocaleDateString("es-ES")}`
                        : "sin link pendiente"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-foreground/45">
            Clientes activos cuyo pagado no cubre el precio de su programa.
            Desde su ficha puedes reenviar o anular el link pendiente.
            {debtorsTotal > debtors.length &&
              ` Se muestran los ${debtors.length} con más importe pendiente.`}
          </p>
        </section>
      )}

      {coaching && (
        <section className="space-y-4">
          <h2 className="text-base font-semibold tracking-tight">Coaching</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <KpiCard icon="users" label="Clientes activos" value={String(coaching.global.activos)} />
            <KpiCard icon="renew" label="Renovación" {...pctParts(coaching.global.renov_pct)} />
            <KpiCard icon="target" label="Resultados" {...pctParts(coaching.global.resultados)} />
            <KpiCard icon="star" label="Sat. programa" {...notaParts(coaching.global.sat_programa)} />
            <KpiCard icon="heart" label="Sat. coach" {...notaParts(coaching.global.sat_coach)} />
          </div>
          {coaching.perCoach.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-surface">
                  <tr className="text-left">
                    <th className={thBase}>Coach</th>
                    <th className={`${thBase} text-right`}>Activos</th>
                    <th className={`${thBase} text-right`}>Renovación</th>
                    <th className={`${thBase} text-right`}>Resultados</th>
                    <th className={`${thBase} text-right`}>Sat. programa</th>
                    <th className={`${thBase} text-right`}>Sat. coach</th>
                  </tr>
                </thead>
                <tbody>
                  {coaching.perCoach.map((row) => (
                    <tr
                      key={row.key}
                      className="border-t border-border/70 transition-colors hover:bg-surface/60"
                    >
                      <td className={`${tdBase} font-medium`}>{row.name}</td>
                      <td className={`${tdBase} text-right tabular-nums`}>{row.k.activos}</td>
                      <td className={`${tdBase} text-right`}><Pct value={row.k.renov_pct} /></td>
                      <td className={`${tdBase} text-right`}><Pct value={row.k.resultados} /></td>
                      <td className={`${tdBase} text-right tabular-nums text-foreground/70`}>{fmtNota(row.k.sat_programa)}</td>
                      <td className={`${tdBase} text-right tabular-nums text-foreground/70`}>{fmtNota(row.k.sat_coach)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
