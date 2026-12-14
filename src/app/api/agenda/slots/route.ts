import { busyRanges } from "@/lib/google";
import { adminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import {
  clientIp,
  guardarHuecos,
  huecosEnCache,
  limiteReserva,
  type Slot,
} from "../proteccion";

export const dynamic = "force-dynamic";

const SLOT_MS = 60 * 60 * 1000;

function overlaps(slot: Slot, busy: { start: string; end: string }[]) {
  const s = new Date(slot.starts_at).getTime();
  const e = s + SLOT_MS;
  return busy.some(
    (b) => s < new Date(b.end).getTime() && e > new Date(b.start).getTime()
  );
}

// Huecos de agenda (horarios propios) filtrados por el free/busy de Google de cada closer
export async function GET(request: Request) {
  // multi-tenant: el account del landing sale del host
  const host = request.headers.get("host") ?? "";

  // N12: cada consulta lanza un freeBusy por closer. Lo cacheado no toca ni la base ni
  // Google, así que solo se limita (por IP) lo que sí los toca.
  const cached = huecosEnCache(host);
  if (cached) return NextResponse.json(cached);

  const admin = adminClient();
  const { data: account, error: accountError } = await admin.rpc(
    "account_by_host",
    { p_host: host }
  );
  // Un fallo de la base es un 500, no «sin huecos»: para el visitante es lo mismo (el
  // formulario trata cualquier error como lista vacía), pero así se ve en los logs.
  if (accountError) {
    console.error("agenda/slots host", accountError.message);
    return NextResponse.json({ error: "db" }, { status: 500 });
  }
  if (!account) return NextResponse.json([]);

  // si el contador falla se sirve igual: leer huecos no escribe nada y la caché ya
  // acota el coste; la reserva sí falla cerrada
  const limite = await limiteReserva(admin, account, "slots", clientIp(request));
  if (limite === "limit") {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const { data, error } = await admin.rpc("available_slots", {
    p_account: account,
    days_ahead: 14,
  });
  if (error) {
    console.error("agenda/slots", error.message);
    return NextResponse.json({ error: "db" }, { status: 500 });
  }
  const slots = data ?? [];
  if (!slots.length) {
    guardarHuecos(host, []);
    return NextResponse.json([]);
  }

  const closerIds = [...new Set(slots.map((s) => s.closer_id))];
  const from = slots[0].starts_at;
  const to = new Date(
    new Date(slots[slots.length - 1].starts_at).getTime() + SLOT_MS
  ).toISOString();

  const busyByCloser = new Map<string, { start: string; end: string }[]>();
  await Promise.all(
    closerIds.map(async (id) => {
      busyByCloser.set(id, await busyRanges(id, from, to));
    })
  );

  const free = slots.filter((s) => !overlaps(s, busyByCloser.get(s.closer_id) ?? []));
  guardarHuecos(host, free);
  return NextResponse.json(free);
}
