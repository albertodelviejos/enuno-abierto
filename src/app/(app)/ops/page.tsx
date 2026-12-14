import { requireStaff } from "@/lib/auth";
import { createClient as createSb } from "@supabase/supabase-js";
import { notFound } from "next/navigation";
import { OpsAccessButton } from "@/components/ops-access-button";
import { TriangleAlert } from "lucide-react";

// Panel de operador de la plataforma EnUno: vista global de TODAS las
// instancias. Solo existe donde estén configurados OPS_INSTANCES y
// OPS_ADMIN_EMAIL (el proyecto del operador); en las instancias de clientes
// la ruta devuelve 404. Guard adicional: sesión admin con el email del
// operador.
export const dynamic = "force-dynamic";

type Instance = {
  name: string;
  appUrl: string;
  supabaseUrl: string;
  serviceKey: string;
  ref: string;
  vercelProject: string;
  // entornos del pool multi-tenant: las métricas se filtran por esta cuenta
  accountId?: string;
};

type InstanceStats = {
  name: string;
  appUrl: string;
  ref: string;
  vercelProject: string;
  up: boolean | null;
  clients: number;
  active: number;
  unassigned: number;
  coaches: number;
  monthRevenue: number;
  pendingPayments: number;
  lastCheckin: string | null;
  error?: string;
};

const eur = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

async function collect(inst: Instance): Promise<InstanceStats> {
  const base = {
    name: inst.name,
    appUrl: inst.appUrl,
    ref: inst.ref,
    vercelProject: inst.vercelProject,
  };
  try {
    const sb = createSb(inst.supabaseUrl, inst.serviceKey, {
      auth: { persistSession: false },
    });
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    // en entradas del pool, cada consulta se acota a la cuenta del entorno
    const acc = inst.accountId;
    const clientsQ = sb.from("clients").select("id, status").is("archived_at", null);
    const coachesQ = sb
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "coach");
    const paidQ = sb
      .from("payments")
      .select("amount")
      .eq("status", "pagado")
      .gte("paid_at", monthStart.toISOString());
    const pendingQ = sb
      .from("payments")
      .select("id", { count: "exact", head: true })
      .eq("status", "pendiente");
    const lastCkQ = sb
      .from("client_checkins")
      .select("created_at")
      .order("created_at", { ascending: false })
      .limit(1);
    const [health, clients, coaches, paid, pending, lastCk] = await Promise.all([
      fetch(`${inst.appUrl}/login`, {
        signal: AbortSignal.timeout(6000),
        cache: "no-store",
      })
        .then((r) => r.ok)
        .catch(() => false),
      acc ? clientsQ.eq("account_id", acc) : clientsQ,
      acc ? coachesQ.eq("account_id", acc) : coachesQ,
      acc ? paidQ.eq("account_id", acc) : paidQ,
      acc ? pendingQ.eq("account_id", acc) : pendingQ,
      (acc ? lastCkQ.eq("account_id", acc) : lastCkQ).maybeSingle(),
    ]);

    const rows = clients.data ?? [];
    return {
      ...base,
      up: health,
      clients: rows.length,
      active: rows.filter((c) => c.status === "activo").length,
      unassigned: rows.filter((c) => c.status === "por_asignar").length,
      coaches: coaches.count ?? 0,
      monthRevenue: (paid.data ?? []).reduce((s, p) => s + Number(p.amount), 0),
      pendingPayments: pending.count ?? 0,
      lastCheckin: lastCk.data?.created_at ?? null,
    };
  } catch (e) {
    return {
      ...base,
      up: null,
      clients: 0,
      active: 0,
      unassigned: 0,
      coaches: 0,
      monthRevenue: 0,
      pendingPayments: 0,
      lastCheckin: null,
      error: e instanceof Error ? e.message : "error",
    };
  }
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border p-4">
      <h2 className="text-sm font-medium opacity-60">{label}</h2>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

export default async function OpsPage() {
  const raw = process.env.OPS_INSTANCES;
  const opsEmail = process.env.OPS_ADMIN_EMAIL;
  if (!raw || !opsEmail) notFound();

  const { user, role } = await requireStaff();
  if (role !== "admin" || user.email !== opsEmail) notFound();

  let instances: Instance[] = [];
  try {
    instances = JSON.parse(raw) as Instance[];
  } catch {
    return <p className="text-sm text-danger">OPS_INSTANCES no es JSON válido.</p>;
  }

  const stats = await Promise.all(instances.map(collect));
  const totals = stats.reduce(
    (t, s) => ({
      clients: t.clients + s.clients,
      active: t.active + s.active,
      revenue: t.revenue + s.monthRevenue,
      pending: t.pending + s.pendingPayments,
      down: t.down + (s.up === false || s.error ? 1 : 0),
    }),
    { clients: 0, active: 0, revenue: 0, pending: 0, down: 0 }
  );

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold">EnUno · Operaciones</h1>
        <p className="text-sm opacity-60">
          Todas las instancias en vivo. Consultado ahora mismo, instancia a
          instancia.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Tile label="Instancias" value={String(stats.length)} />
        <Tile
          label="Caídas"
          value={totals.down ? `${totals.down}` : "0 ✓"}
        />
        <Tile label="Clientes (activos)" value={`${totals.clients} (${totals.active})`} />
        <Tile label="Facturación del mes" value={eur.format(totals.revenue)} />
        <Tile label="Pagos pendientes" value={String(totals.pending)} />
      </div>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs opacity-60">
              <th className="px-4 py-2 font-medium">Instancia</th>
              <th className="px-4 py-2 font-medium">Estado</th>
              <th className="px-4 py-2 font-medium">Clientes</th>
              <th className="px-4 py-2 font-medium">Por asignar</th>
              <th className="px-4 py-2 font-medium">Coaches</th>
              <th className="px-4 py-2 font-medium">Facturación mes</th>
              <th className="px-4 py-2 font-medium">Pdtes.</th>
              <th className="px-4 py-2 font-medium">Último control</th>
              <th className="px-4 py-2 font-medium">Accesos</th>
            </tr>
          </thead>
          <tbody>
            {stats.map((s) => (
              <tr
                key={s.name}
                className="border-b border-border last:border-0 "
              >
                <td className="px-4 py-2 font-medium">
                  <a href={s.appUrl} target="_blank" className="hover:underline">
                    {s.name}
                  </a>
                </td>
                <td className="px-4 py-2">
                  {s.error ? (
                    <span className="text-danger" title={s.error}>
                      <TriangleAlert className="inline h-4 w-4 shrink-0 align-[-3px] text-warning" aria-hidden="true" /> error
                    </span>
                  ) : s.up ? (
                    <span className="text-success">● up</span>
                  ) : (
                    <span className="text-danger">● caída</span>
                  )}
                </td>
                <td className="px-4 py-2 tabular-nums">
                  {s.clients} ({s.active} activos)
                </td>
                <td className="px-4 py-2 tabular-nums">
                  {s.unassigned > 0 ? (
                    <span className="text-warning">
                      {s.unassigned}
                    </span>
                  ) : (
                    "0"
                  )}
                </td>
                <td className="px-4 py-2 tabular-nums">{s.coaches}</td>
                <td className="px-4 py-2 tabular-nums">{eur.format(s.monthRevenue)}</td>
                <td className="px-4 py-2 tabular-nums">{s.pendingPayments}</td>
                <td className="px-4 py-2 opacity-70">
                  {s.lastCheckin
                    ? new Date(s.lastCheckin).toLocaleDateString("es-ES")
                    : "—"}
                </td>
                <td className="px-4 py-2 text-xs">
                  <OpsAccessButton refId={s.ref} />{" "}
                  <a
                    href={`https://supabase.com/dashboard/project/${s.ref}`}
                    target="_blank"
                    className="opacity-60 hover:opacity-100 hover:underline"
                  >
                    Supabase
                  </a>{" "}
                  ·{" "}
                  <a
                    href={`https://vercel.com/albertodelviejos-projects/${s.vercelProject}`}
                    target="_blank"
                    className="opacity-60 hover:opacity-100 hover:underline"
                  >
                    Vercel
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs opacity-50">
        Las instancias nuevas se añaden al env OPS_INSTANCES del proyecto
        enuno (ver docs/SETUP-CLIENTE.md).
      </p>
    </div>
  );
}
