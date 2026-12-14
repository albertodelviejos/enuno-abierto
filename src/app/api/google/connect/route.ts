import { createClient } from "@/lib/supabase/server";
import {
  GOOGLE_STATE_COOKIE,
  GOOGLE_STATE_PATH,
  GOOGLE_STATE_TTL_S,
  googleAuthUrl,
  isSameOriginPost,
  newOAuthState,
} from "@/lib/google";
import { NextResponse, type NextRequest } from "next/server";

// Arranca la conexión con Google Calendar. Solo desde el botón de Ajustes (POST
// del mismo origen): encadenado a un login CSRF, un simple enlace a esta ruta
// colgaba el Google de la víctima del usuario EnUno del atacante.
export async function POST(request: NextRequest) {
  if (!isSameOriginPost(request.headers)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", request.nextUrl.origin), 303);
  }

  const { state, cookie } = newOAuthState(user.id);
  const response = NextResponse.redirect(googleAuthUrl(state), 303);
  response.cookies.set(GOOGLE_STATE_COOKIE, cookie, {
    httpOnly: true,
    // Lax: tiene que viajar en la vuelta desde accounts.google.com (navegación GET)
    sameSite: "lax",
    // en local se sirve por http y una cookie Secure no se guardaría
    secure: request.nextUrl.protocol === "https:",
    path: GOOGLE_STATE_PATH,
    maxAge: GOOGLE_STATE_TTL_S,
  });
  return response;
}

// Un GET (enlace, <img>, redirección) ya no conecta nada: lleva a Ajustes, donde
// está el botón y se ve a qué usuario de EnUno se va a vincular.
export function GET(request: NextRequest) {
  return NextResponse.redirect(new URL("/ajustes", request.nextUrl.origin), 303);
}
