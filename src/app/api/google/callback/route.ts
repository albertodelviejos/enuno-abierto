import { createClient } from "@/lib/supabase/server";
import {
  GOOGLE_STATE_COOKIE,
  GOOGLE_STATE_PATH,
  checkOAuthState,
  exchangeCode,
} from "@/lib/google";
import { adminClient } from "@/lib/supabase/admin";
import { NextResponse, type NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const state = params.get("state");
  const saved = request.cookies.get(GOOGLE_STATE_COOKIE)?.value;

  // El state es de un solo uso: la cookie se borra salga como salga
  const done = (path: string) => {
    const response = NextResponse.redirect(`${appUrl}${path}`);
    response.cookies.delete({ name: GOOGLE_STATE_COOKIE, path: GOOGLE_STATE_PATH });
    return response;
  };
  const fail = () => done("/ajustes?google=error");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return done("/login");

  // Antes de canjear nada: el código tiene que volver del «Conectar» que pulsó
  // este mismo usuario en este navegador (§12). Si no, ni se toca Google.
  if (!code || !checkOAuthState(saved, state, user.id)) return fail();

  // adminClient() no lleva la sesión, así que el trigger no puede sellar
  // account_id (NOT NULL) y el upsert fallaba: el negocio sale de la sesión del
  // usuario y se escribe explícito.
  const { data: accountId, error: accountError } =
    await supabase.rpc("current_account_id");
  if (accountError || !accountId) return fail();

  try {
    const tokens = await exchangeCode(code);

    let email = "";
    if (tokens.id_token) {
      const payload = JSON.parse(
        Buffer.from(tokens.id_token.split(".")[1], "base64url").toString()
      );
      email = payload.email ?? "";
    }

    const admin = adminClient();
    const { data: existing, error: readError } = await admin
      .from("google_tokens")
      .select("refresh_token")
      .eq("user_id", user.id)
      .maybeSingle();
    if (readError) return fail();

    // Google solo devuelve refresh_token la primera vez; conservar el previo.
    // Sin ninguno la conexión caduca en una hora: mejor decirlo ya.
    const refreshToken = tokens.refresh_token || existing?.refresh_token;
    if (!refreshToken) return fail();

    // Un upsert pasa siempre por el insert (y sus NOT NULL) aunque la fila
    // exista, así que va completo; user_id es la PK de google_tokens.
    const { error: writeError } = await admin.from("google_tokens").upsert(
      {
        user_id: user.id,
        account_id: accountId,
        email,
        refresh_token: refreshToken,
        access_token: tokens.access_token,
        expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
      },
      { onConflict: "user_id" }
    );
    if (writeError) return fail();

    return done("/ajustes?google=ok");
  } catch {
    return fail();
  }
}
