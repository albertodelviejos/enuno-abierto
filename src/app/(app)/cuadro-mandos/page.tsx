import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { must } from "@/lib/supabase/must";
import Link from "next/link";
import { KpiCard, Pct, thBase, tdBase, trBase } from "@/components/kpi-card";

type Metrics = {
  leads_nuevos: number;
  leads_ia: number;
  agendadas: number;
  realizadas: number;
  no_acude: number;
  ventas: number;
  facturacion: number;
  por_closer: {
    nombre: string;
    agendadas: number;
    realizadas: number;
    ventas: number;
  }[];
};

type Kpis = {
  facturacion: number;
  gastos: number;
  beneficio: number;
  margen: number | null;
  altas: number;
  ticket_medio: number | null;
  cac: number | null;
  clientes_activos: number;
  renov_logradas: number;
  renov_perdidas: number;
  renov_pendientes: number;
  tasa_renovacion: number | null;
  ltv: number;
  ltv_cac: number | null;
  por_coach: {
    nombre: string;
    pendientes: number;
    logradas: number;
    perdidas: number;
  }[];
};

const eur = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

type Vista = "mes" | "trimestre" | "anual";

function range(mes: string, vista: Vista) {
  const [y, m] = mes.split("-").map(Number);
  if (vista === "anual") {
    return {
      from: new Date(Date.UTC(y, 0, 1)),
      to: new Date(Date.UTC(y + 1, 0, 1)),
      label: String(y),
    };
  }
  if (vista === "trimestre") {
    const q = Math.floor((m - 1) / 3);
    return {
      from: new Date(Date.UTC(y, q * 3, 1)),
      to: new Date(Date.UTC(y, q * 3 + 3, 1)),
      label: `T${q + 1} ${y}`,
    };
  }
  return {
    from: new Date(Date.UTC(y, m - 1, 1)),
    to: new Date(Date.UTC(y, m, 1)),
    label: new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("es-ES", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }),
  };
}

function shiftMonth(mes: string, delta: number) {
  const [y, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

const num0 = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });
const eurParts = (v: number | null | undefined) => ({
  value: num0.format(v ?? 0),
  unit: "€",
});
const pctParts = (v: number | null) =>
  v == null ? { value: "—" } : { value: String(v), unit: "%" };

export default async function CuadroMandosPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; vista?: string }>;
}) {
  await requireStaff(["admin", "comercial"]);
  const supabase = await createClient();

  const { mes: mesParam, vista: vistaParam } = await searchParams;
  const now = new Date();
  const mes =
    mesParam && /^\d{4}-\d{2}$/.test(mesParam)
      ? mesParam
      : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const vista: Vista = ["mes", "trimestre", "anual"].includes(vistaParam ?? "")
    ? (vistaParam as Vista)
    : "mes";
  const { from, to, label } = range(mes, vista);
  const step = vista === "anual" ? 12 : vista === "trimestre" ? 3 : 1;

  // Son los números con los que se decide: si falla uno, error.tsx en vez de ceros
  const [metricsResult, kpisResult, adsResult] = await Promise.all([
    supabase.rpc("commercial_metrics", {
      p_from: from.toISOString(),
      p_to: to.toISOString(),
    }),
    supabase.rpc("business_kpis", {
      p_from: from.toISOString(),
      p_to: to.toISOString(),
    }),
    supabase.rpc("ads_kpis", {
      p_from: from.toISOString(),
      p_to: to.toISOString(),
    }),
  ]);
  const data = must(metricsResult, "commercial_metrics");
  const kpisData = must(kpisResult, "business_kpis");
  const adsData = must(adsResult, "ads_kpis");
  const ads = adsData as {
    spend: number;
    leads: number;
    coste_por_lead: number | null;
    roas: number | null;
  } | null;
  const m = (data ?? {}) as Metrics;
  const k = kpisData as Kpis | null;

  const showRate =
    m.realizadas + m.no_acude > 0
      ? Math.round((m.realizadas / (m.realizadas + m.no_acude)) * 100)
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Cuadro de mandos</h1>
        <div className="flex items-center gap-2 text-sm">
          <span className="flex rounded-lg border border-border p-0.5 text-xs">
            {(["mes", "trimestre", "anual"] as Vista[]).map((v) => (
              <Link
                key={v}
                href={`/cuadro-mandos?mes=${mes}&vista=${v}`}
                className={`rounded-md px-2 py-1 capitalize ${
                  vista === v ? "bg-action text-action-ink" : "opacity-60"
                }`}
              >
                {v}
              </Link>
            ))}
          </span>
          <Link
            href={`/cuadro-mandos?mes=${shiftMonth(mes, -step)}&vista=${vista}`}
            className="rounded-lg border border-border px-2 py-1 hover:bg-hovered"
          >
            ←
          </Link>
          <span className="w-36 text-center font-medium capitalize">
            {label}
          </span>
          <Link
            href={`/cuadro-mandos?mes=${shiftMonth(mes, step)}&vista=${vista}`}
            className="rounded-lg border border-border px-2 py-1 hover:bg-hovered"
          >
            →
          </Link>
        </div>
      </div>

      {k && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard icon="euro" label="Facturación" {...eurParts(k.facturacion)} />
            <KpiCard icon="expense" label="Gastos" {...eurParts(k.gastos)} />
            <KpiCard
              icon="profit"
              label="Beneficio"
              {...eurParts(k.beneficio)}
              hero
              hint={k.margen !== null ? `Margen ${k.margen} %` : undefined}
            />
            <KpiCard
              icon="users"
              label="Clientes activos"
              value={String(k.clientes_activos ?? 0)}
            />
            <KpiCard
              icon="newuser"
              label="Altas"
              value={String(k.altas ?? 0)}
              hint={
                k.ticket_medio !== null
                  ? `Ticket medio ${eur.format(k.ticket_medio)}`
                  : undefined
              }
            />
            <KpiCard
              icon="target"
              label="CAC"
              {...(k.cac !== null ? eurParts(k.cac) : { value: "—" })}
              hint="Ads + equipo / altas"
            />
            <KpiCard
              icon="coin"
              label="LTV"
              {...eurParts(k.ltv)}
              hint={k.ltv_cac !== null ? `LTV/CAC ${k.ltv_cac}` : undefined}
            />
            <KpiCard
              icon="renew"
              label="Tasa de renovación"
              {...pctParts(k.tasa_renovacion)}
              hint={`${k.renov_logradas} logradas · ${k.renov_perdidas} perdidas · ${k.renov_pendientes} pendientes`}
            />
          </div>

          {(k.por_coach ?? []).length > 0 && (
            <section className="space-y-2">
              <h2 className="text-base font-semibold tracking-tight">
                Renovaciones por coach
              </h2>
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-sm">
                  <thead className="bg-surface">
                    <tr className="text-left">
                      <th className={thBase}>Coach</th>
                      <th className={`${thBase} text-right`}>Pendientes</th>
                      <th className={`${thBase} text-right`}>Logradas</th>
                      <th className={`${thBase} text-right`}>Perdidas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {k.por_coach.map((c) => (
                      <tr key={c.nombre} className={trBase}>
                        <td className={`${tdBase} font-medium`}>{c.nombre}</td>
                        <td className={`${tdBase} text-right tabular-nums text-foreground/60`}>
                          {c.pendientes}
                        </td>
                        <td className={`${tdBase} text-right tabular-nums`}>
                          {c.logradas}
                        </td>
                        <td className={`${tdBase} text-right tabular-nums text-foreground/60`}>
                          {c.perdidas}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      <section className="space-y-2">
        <h2 className="text-base font-semibold tracking-tight">Comercial</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard icon="euro" label="Facturación" {...eurParts(m.facturacion)} />
          <KpiCard icon="sale" label="Ventas" value={String(m.ventas ?? 0)} />
          <KpiCard
            icon="users"
            label="Leads nuevos"
            value={String(m.leads_nuevos ?? 0)}
            hint={
              m.leads_nuevos > 0
                ? `${m.leads_ia} agendados por la IA setter`
                : undefined
            }
          />
          <KpiCard
            icon="target"
            label="Show rate"
            {...pctParts(showRate)}
            hint={
              showRate === null
                ? "Sin llamadas cerradas en el periodo"
                : `${m.realizadas} realizadas · ${m.no_acude} no acude`
            }
          />
          <KpiCard icon="calendar" label="Llamadas agendadas" value={String(m.agendadas ?? 0)} />
          <KpiCard icon="phone" label="Llamadas realizadas" value={String(m.realizadas ?? 0)} />
          {ads && (
            <>
              <KpiCard
                icon="expense"
                label="Gasto en ads"
                {...eurParts(ads.spend)}
                hint={
                  ads.coste_por_lead !== null
                    ? `${eur.format(ads.coste_por_lead)} por lead`
                    : undefined
                }
              />
              <KpiCard
                icon="chart"
                label="ROAS"
                {...(ads.roas !== null ? { value: String(ads.roas), unit: "x" } : { value: "—" })}
                hint="Ventas / gasto en ads"
              />
            </>
          )}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold tracking-tight">Por closer</h2>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface">
              <tr className="text-left">
                <th className={thBase}>Closer</th>
                <th className={`${thBase} text-right`}>Agendadas</th>
                <th className={`${thBase} text-right`}>Realizadas</th>
                <th className={`${thBase} text-right`}>Ventas</th>
                <th className={`${thBase} text-right`}>% cierre</th>
              </tr>
            </thead>
            <tbody>
              {(m.por_closer ?? []).map((c) => (
                <tr key={c.nombre} className={trBase}>
                  <td className={`${tdBase} font-medium`}>{c.nombre}</td>
                  <td className={`${tdBase} text-right tabular-nums text-foreground/60`}>
                    {c.agendadas}
                  </td>
                  <td className={`${tdBase} text-right tabular-nums text-foreground/60`}>
                    {c.realizadas}
                  </td>
                  <td className={`${tdBase} text-right tabular-nums`}>
                    {c.ventas}
                  </td>
                  <td className={`${tdBase} text-right`}>
                    <Pct
                      value={
                        c.realizadas > 0
                          ? Math.round((c.ventas / c.realizadas) * 100)
                          : null
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-foreground/45">
          Todo se calcula a partir de leads, llamadas, pagos, gastos y facturas
          del equipo registrados en la app.
        </p>
      </section>
    </div>
  );
}
