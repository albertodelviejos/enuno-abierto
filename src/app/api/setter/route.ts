import { adminClient } from "@/lib/supabase/admin";
import { notifySetter } from "@/lib/setter";
import { requireStaffApi } from "@/lib/auth";
import { isOneOf, isUuid, readJsonObject } from "@/lib/validate";
import { NextResponse, type NextRequest } from "next/server";

const EVENTS = ["lead.new", "lead.booked"] as const;

// EXT-03: empuja un lead al webhook del setter IA (lo dispara el equipo)
export async function POST(request: NextRequest) {
  const body = await readJsonObject(request);
  const lead_id = body?.lead_id;
  const event = body?.event;
  if (!isUuid(lead_id) || !isOneOf(EVENTS, event)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  // cualquier rol del equipo, en su negocio activo
  const auth = await requireStaffApi();
  if (!auth.ok) return auth.response;
  const account = auth.accountId;

  const { data: lead, error: leadError } = await adminClient()
    .from("leads")
    .select("id, full_name, email, phone, account_id")
    .eq("id", lead_id)
    .eq("account_id", account)
    .maybeSingle();
  if (leadError) return NextResponse.json({ error: "db" }, { status: 500 });
  if (!lead) return NextResponse.json({ error: "not_found" }, { status: 404 });

  await notifySetter(event, lead);
  return NextResponse.json({ ok: true });
}
