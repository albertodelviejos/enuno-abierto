import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import type { Appointment, Lead, Profile } from "@/lib/types";
import { CallRow } from "@/components/call-row";
import {
  CalendarClock,
  CircleDot,
  Headset,
  PhoneCall,
  User,
} from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Table, TableHead } from "@/components/table-head";

export default async function LlamadasPage() {
  // appointments solo lo leen admin y comercial (RLS): al coach esto le saldría vacío
  const { user, role } = await requireStaff(["admin", "comercial"]);
  const supabase = await createClient();

  // Server component: se renderiza una vez por petición, así que leer la hora
  // aquí es leer la de la petición.
  const now = new Date();
  let query = supabase
    .from("appointments")
    .select("*, leads(*), profiles(full_name)")
    .gte("starts_at", new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString())
    .order("starts_at");
  // el comercial ve solo sus llamadas; el admin las de todos
  if (role === "comercial") query = query.eq("closer_id", user.id);

  const { data: appts } = await query;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Llamadas</h1>
      {!appts?.length ? (
        <EmptyState icon={PhoneCall} title="No hay llamadas próximas">
          Se crean solas cuando un lead agenda desde /agenda.
        </EmptyState>
      ) : (
        <Table>
            <TableHead
              cols={[
                { label: "Lead", icon: User, className: "w-full" },
                { label: "Cuándo", icon: CalendarClock },
                { label: "Closer", icon: Headset },
                { label: "Estado", icon: CircleDot },
              ]}
            />
            <tbody>
              {(
                appts as (Appointment & {
                  leads: Lead;
                  profiles: Pick<Profile, "full_name">;
                })[]
              ).map((a) => (
                <CallRow key={a.id} appointment={a} />
              ))}
            </tbody>
        </Table>
      )}
    </div>
  );
}
