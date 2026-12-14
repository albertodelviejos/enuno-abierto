import { createClient } from "@/lib/supabase/server";
import { requireClient } from "@/lib/auth";
import Link from "next/link";
import type {
  AvailableGroupSession,
} from "@/lib/types";
import { AppReservas } from "@/components/app-reservas";


// RSV-03: reservas del cliente — sesiones disponibles, reservar/cancelar,
// lista de espera y saldo de bonos.
export default async function AppReservasPage() {
  // sin ficha de cliente en el negocio activo, a /app, que lo explica
  const { clientId } = await requireClient();
  const supabase = await createClient();

  const [{ data: sessions }, { data: packs }, { data: settings }] =
    await Promise.all([
      supabase.rpc("available_group_sessions"),
      supabase
        .from("session_packs")
        .select("*")
        .eq("client_id", clientId)
        .order("created_at", { ascending: false }),
      supabase.from("booking_settings").select("*").maybeSingle(),
    ]);

  const packList = packs ?? [];
  const { data: uses } = packList.length
    ? await supabase
        .from("pack_uses")
        .select("*")
        .in(
          "pack_id",
          packList.map((p) => p.id)
        )
    : { data: [] };

  // Server component: se renderiza una vez por petición, así que esta es la hora
  // de la petición. AppReservas la recibe como prop en vez de leer el reloj al
  // renderizar, para que el HTML y la hidratación coincidan.
  const now = new Date();

  return (
    <div className="space-y-4">
      <Link href="/app" className="text-sm opacity-60 hover:opacity-100">
        ← Mi plan
      </Link>
      <AppReservas
        sessions={(sessions as AvailableGroupSession[]) ?? []}
        packs={packList}
        uses={uses ?? []}
        settings={settings}
        nowMs={now.getTime()}
      />
    </div>
  );
}
