"use client";

import { createClient } from "@/lib/supabase/client";
import { mutate } from "@/lib/supabase/must";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import type { Appointment, AppointmentStatus, Lead, Profile } from "@/lib/types";
import { fmtDate, fmtTime } from "@/lib/crm";
import { cell, row } from "@/components/table-head";

const STATUS_LABELS: Record<AppointmentStatus, string> = {
  agendada: "Agendada",
  realizada: "Realizada",
  no_acude: "No acude",
  cancelada: "Cancelada",
};

export function CallRow({
  appointment,
}: {
  appointment: Appointment & {
    leads: Lead;
    profiles: Pick<Profile, "full_name">;
  };
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function setStatus(status: AppointmentStatus) {
    setError(null);
    const supabase = createClient();
    const { error } = await mutate(
      supabase.from("appointments").update({ status }).eq("id", appointment.id)
    );
    if (error) return setError(error);
    router.refresh();
  }

  // fila de tabla: la fecha, el closer y el estado son columnas con cabecera,
  // no un subtítulo gris con puntos separadores
  return (
    <tr className={row}>
      <td className={cell}>
        <Link
          href={`/leads/${appointment.lead_id}`}
          className="font-medium hover:text-accent"
        >
          {appointment.leads.full_name}
        </Link>
      </td>
      <td className={`whitespace-nowrap text-muted ${cell}`}>
        <span className="capitalize">{fmtDate(appointment.starts_at)}</span>{" "}
        {fmtTime(appointment.starts_at)}
      </td>
      <td className={`whitespace-nowrap text-muted ${cell}`}>
        {appointment.profiles.full_name}
      </td>
      <td className={cell}>
        <select
          value={appointment.status}
          onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
          className="rounded-button border border-line-strong bg-card px-2 py-1"
        >
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {error && <p className="pt-1 text-sm text-danger">{error}</p>}
      </td>
    </tr>
  );
}
