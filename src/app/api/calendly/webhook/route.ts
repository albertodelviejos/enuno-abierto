import { NextResponse } from "next/server";

// Deprecado en multi-tenant: cada coach apunta su webhook de Calendly a
// /api/calendly/webhook/<accountId> (ver [account]/route.ts). El endpoint sin account
// ya no puede resolver el tenant.
export async function POST() {
  return NextResponse.json(
    { error: "gone", detail: "usar /api/calendly/webhook/<accountId>" },
    { status: 410 }
  );
}
