import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import type { Appointment, Lead } from "@/lib/types";
import { LEAD_STATUS_LABELS, fmtTime, TZ } from "@/lib/crm";
import Link from "next/link";
import {
  CalendarClock,
  CircleDot,
  TriangleAlert,
  User,
  UserPlus,
} from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Segmented, SegmentedLink } from "@/components/segmented";
import { cell, row, Table, TableHead } from "@/components/table-head";

const ACTIVE_STATUSES = [
  "sin_contactar",
  "avisado",
  "caso_enviado",
  "recordado",
] as const;

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string }>;
}) {
  const { ver } = await searchParams;
  const showAll = ver === "todos";
  // leads es de admin y comercial (RLS): al coach esto le saldría vacío
  await requireStaff(["admin", "comercial"]);
  const supabase = await createClient();

  let query = supabase
    .from("leads")
    .select("*, appointments(*)")
    .order("created_at", { ascending: false });
  if (!showAll) query = query.in("status", [...ACTIVE_STATUSES]);

  const { data: leads } = await query;
  // Server component: se renderiza una vez por petición, así que la hora se lee
  // una sola vez aquí y vale para todas las filas.
  const now = new Date();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Leads</h1>
        <div className="flex items-center gap-2 text-sm">
          {/* mismo grupo segmentado que el semáforo de clientes: es un filtro,
              no dos enlaces sueltos subrayados */}
          <Segmented>
            <SegmentedLink href="/leads" active={!showAll}>
              Activos
            </SegmentedLink>
            <SegmentedLink href="/leads?ver=todos" active={showAll}>
              Todos
            </SegmentedLink>
          </Segmented>
          <Link
            href="/leads/nuevo"
            className="rounded-button bg-action px-3 py-1.5 font-medium text-action-ink"
          >
            + Añadir lead
          </Link>
        </div>
      </div>

      {!leads?.length ? (
        <EmptyState
          icon={UserPlus}
          title={`No hay leads ${showAll ? "" : "activos"}`.trim()}
          action={
            <Link
              href="/leads/nuevo"
              className="rounded-button bg-action px-3 py-1.5 text-sm font-medium text-action-ink"
            >
              + Añadir lead
            </Link>
          }
        >
          Los nuevos llegan solos desde la landing de agendado (/agenda).
        </EmptyState>
      ) : (
        <Table>
            <TableHead
              cols={[
                { label: "Lead", icon: User, className: "w-full" },
                { label: "Cita", icon: CalendarClock },
                { label: "Avisos", icon: TriangleAlert },
                { label: "Estado", icon: CircleDot },
              ]}
            />
            <tbody>
              {(leads as (Lead & { appointments: Appointment[] })[]).map((lead) => {
                const appt = lead.appointments?.find(
                  (a) => a.status === "agendada"
                );
                const pendingReminder =
                  appt &&
                  lead.status !== "recordado" &&
                  new Date(appt.starts_at).getTime() - now.getTime() <
                    24 * 60 * 60 * 1000;
                return (
                  <tr
                    key={lead.id}
                    className={row}
                  >
                    <td className={cell}>
                      <Link
                        href={`/leads/${lead.id}`}
                        className="block min-w-0 hover:text-accent"
                      >
                        <span className="font-medium">{lead.full_name}</span>
                        <span className="block truncate text-muted">
                          {lead.form?.objetivo || lead.email}
                        </span>
                      </Link>
                    </td>
                    <td className={`whitespace-nowrap ${cell}`}>
                      {appt ? (
                        <span className="text-muted">
                          {new Date(appt.starts_at).toLocaleDateString("es-ES", {
                            day: "numeric",
                            month: "short",
                            timeZone: TZ,
                          })}{" "}
                          {fmtTime(appt.starts_at)}
                        </span>
                      ) : (
                        <span className="text-faint">—</span>
                      )}
                    </td>
                    <td className={cell}>
                      {pendingReminder && (
                        <span className="whitespace-nowrap rounded-full border border-warning/30 bg-warning-wash px-2 py-0.5 text-xs text-warning-ink">
                          Recordatorio pendiente
                        </span>
                      )}
                    </td>
                    <td className={cell}>
                      <span className="whitespace-nowrap rounded-full bg-sunken px-2 py-0.5 text-xs text-body">
                        {LEAD_STATUS_LABELS[lead.status]}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
        </Table>
      )}
    </div>
  );
}
