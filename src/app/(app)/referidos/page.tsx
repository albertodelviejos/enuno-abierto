import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import type { ClientStatus, LeadStatus } from "@/lib/types";
import { CLIENT_STATUS_LABELS, LEAD_STATUS_LABELS } from "@/lib/crm";
import { RecompensaForm } from "@/components/recompensa-form";
import Link from "next/link";
import { CalendarDays, CircleDot, Gift, User, Users } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { cell, row, Table, TableHead } from "@/components/table-head";


// Fase 5 (RET-03): quién ha referido a quién y en qué estado está.
// Clientes ya convertidos + leads referidos aún en el pipeline (estos
// últimos solo los ven admin/comercial por RLS de leads).
export default async function ReferidosPage() {
  const { role } = await requireStaff();
  const supabase = await createClient();

  const [{ data: referredClients }, { data: referredLeads }, { data: settings }] =
    await Promise.all([
      supabase
        .from("clients")
        .select("id, full_name, status, referred_by, created_at")
        .not("referred_by", "is", null)
        .is("archived_at", null)
        .order("created_at", { ascending: false }),
      supabase
        .from("leads")
        .select("id, full_name, status, referred_by, created_at")
        .not("referred_by", "is", null)
        .neq("status", "vendido") // vendido ya aparece como cliente
        .order("created_at", { ascending: false }),
      supabase.from("referral_settings").select("*").maybeSingle(),
    ]);

  const clientsArr =
    (referredClients as {
      id: string;
      full_name: string;
      status: ClientStatus;
      referred_by: string;
      created_at: string;
    }[]) ?? [];
  const leadsArr =
    (referredLeads as {
      id: string;
      full_name: string;
      status: LeadStatus;
      referred_by: string;
      created_at: string;
    }[]) ?? [];

  // nombres de los referidores (si el coach no puede ver al referidor, "—")
  const referrerIds = [
    ...new Set([...clientsArr, ...leadsArr].map((r) => r.referred_by)),
  ];
  const { data: referrers } = referrerIds.length
    ? await supabase
        .from("clients")
        .select("id, full_name")
        .in("id", referrerIds)
    : { data: [] };
  const referrerName = (id: string) =>
    (referrers ?? []).find(
      (r) => r.id === id
    )?.full_name ?? "—";

  // las dos secciones son la misma tabla con distinta ruta y distintas
  // etiquetas de estado, así que se pinta una sola vez
  const tabla = (
    titulo: string,
    filas: {
      id: string;
      full_name: string;
      referred_by: string;
      created_at: string;
      estado: string;
    }[],
    hrefBase: string
  ) => (
    <section className="space-y-2">
      <h2 className="text-sm font-medium text-muted">
        {titulo} ({filas.length})
      </h2>
      <Table>
          <TableHead
            cols={[
              { label: "Refiere", icon: Users },
              { label: "Referido", icon: User, className: "w-full" },
              { label: "Estado", icon: CircleDot },
              { label: "Alta", icon: CalendarDays },
            ]}
          />
          <tbody>
            {filas.map((r) => (
              <tr key={r.id} className={row}>
                <td className={`whitespace-nowrap text-muted ${cell}`}>
                  {referrerName(r.referred_by)}
                </td>
                <td className={cell}>
                  <Link
                    href={`${hrefBase}/${r.id}`}
                    className="font-medium hover:text-accent"
                  >
                    {r.full_name}
                  </Link>
                </td>
                <td className={cell}>
                  <span className="whitespace-nowrap rounded-full bg-sunken px-2 py-0.5 text-xs text-body">
                    {r.estado}
                  </span>
                </td>
                <td className={`whitespace-nowrap text-muted ${cell}`}>
                  {new Date(r.created_at).toLocaleDateString("es-ES")}
                </td>
              </tr>
            ))}
          </tbody>
      </Table>
    </section>
  );

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Referidos</h1>

      {role === "admin" ? (
        <RecompensaForm reward={settings?.reward ?? ""} />
      ) : (
        settings?.reward && (
          <p className="text-sm opacity-70">
            Recompensa configurada: {settings.reward}
          </p>
        )
      )}

      {!clientsArr.length && !leadsArr.length && (
        <EmptyState icon={Gift} title="Aún no hay referidos">
          Cada cliente tiene su enlace en su perfil de la app (/app/perfil);
          cuando alguien agenda con él, aparece aquí.
        </EmptyState>
      )}

      {clientsArr.length > 0 &&
        tabla(
          "Clientes referidos",
          clientsArr.map((r) => ({ ...r, estado: CLIENT_STATUS_LABELS[r.status] })),
          "/clientes"
        )}

      {leadsArr.length > 0 &&
        tabla(
          "Leads referidos aún sin convertir",
          leadsArr.map((r) => ({ ...r, estado: LEAD_STATUS_LABELS[r.status] })),
          "/leads"
        )}
    </div>
  );
}
