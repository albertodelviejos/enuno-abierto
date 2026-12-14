import { createClient } from "@/lib/supabase/server";
import { NextResponse, type NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    // sin sesión /panel acaba en /login igual; el fallo no se ve, pero queda en el log
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) console.error("auth/callback", error.message);
  }
  return NextResponse.redirect(`${origin}/panel`);
}
