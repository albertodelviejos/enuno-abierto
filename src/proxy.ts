import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env-public";
import { isCrossSiteApiWrite, isPublicPath } from "@/lib/proxy-rules";

export async function proxy(request: NextRequest) {
  // La app de cliente se mudó de /mi a /app sin conservar los enlaces profundos.
  // Lo que siga apuntando a /mi (PWAs ya instaladas con start_url /mi, emails
  // antiguos) aterriza en el login de cliente: si tiene sesión, la regla de más
  // abajo lo lleva a /app. Sin esto acababa en el login del EQUIPO —donde podía
  // crearse una cuenta de staff huérfana— o en un 404 pelado.
  const path = request.nextUrl.pathname;
  if (path === "/mi" || path.startsWith("/mi/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/app/login";
    return NextResponse.redirect(url);
  }

  // CSRF: una escritura a /api/* desde otra web (Origin de otro host) no llega a la ruta.
  // Antes de nada más: ni se mira la sesión. Excepciones y criterio en proxy-rules.ts.
  if (isCrossSiteApiWrite(request.method, path, request.headers)) {
    return NextResponse.json({ error: "origin" }, { status: 403 });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    publicEnv.supabaseUrl,
    publicEnv.supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // A13. Ruta pública: no se pregunta a Auth quién es, porque nada depende de ello.
  // getSession() solo lee la cookie (sin red, y sin cookie no hace nada); únicamente si
  // el token ya caducó lo renueva y lo escribe en la respuesta. Eso hay que hacerlo aquí:
  // /agenda, /agenda/confirmacion y /auth/confirm leen la sesión desde un Server
  // Component, que puede renovar el token pero no guardar la cookie, y el refresh token
  // ya gastado acabaría cerrando la sesión. No se usa para decidir nada.
  if (isPublicPath(path)) {
    await supabase.auth.getSession();
    return response;
  }

  // Ruta protegida: getClaims() verifica la firma del JWT (y renueva el token si ha
  // caducado). Con claves asimétricas lo hace en local contra el JWKS, que se cachea por
  // instancia; con el secreto HS256 de siempre, supabase-js pregunta a Auth (getUser),
  // como antes. No detecta una sesión revocada hasta que caduca el token (1 h): esto es
  // la comprobación optimista del proxy, la de verdad la hacen el layout y las páginas
  // con getMe() / requireStaff() (src/lib/auth.ts), y la RLS en cada consulta.
  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims?.sub;

  const isLogin = path.startsWith("/login");
  const isClientLogin = path.startsWith("/app/login");
  if (!signedIn && !isLogin && !isClientLogin) {
    const url = request.nextUrl.clone();
    // la app de cliente (/app) tiene su propio login; el resto va al login de equipo
    url.pathname = path.startsWith("/app") ? "/app/login" : "/login";
    return NextResponse.redirect(url);
  }
  if (signedIn && isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = "/panel";
    return NextResponse.redirect(url);
  }
  if (signedIn && isClientLogin) {
    const url = request.nextUrl.clone();
    url.pathname = "/app";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    // robots.txt y sitemap.xml quedan fuera a propósito: los pide un crawler sin sesión y
    // sin la excepción caían en el redirect a /login de más arriba, o sea que el sitio no
    // tenía ni robots ni sitemap rastreables.
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
