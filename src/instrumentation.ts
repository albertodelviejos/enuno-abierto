import type { Instrumentation } from "next";

// Una línea JSON por cada error que Next captura en el servidor: render de páginas, route
// handlers, server actions y el proxy. Va a console.error, o sea a los logs de Vercel, y de
// ahí a un log drain si algún día se conecta uno. El JSON es para poder filtrar por campo
// (msg, route, digest) en vez de buscar texto.
//
// El digest es el mismo que ve el usuario en las páginas de error («Referencia: …»): con él
// se encuentra esta línea.
//
// Lo que NO se escribe, a propósito: cuerpos, cabeceras ni cookies (llevan tokens de sesión
// y datos personales), ni la query string (?code= de OAuth, tokens). En la ruta se tapan
// los segmentos opacos: los enlaces de onboarding y de formularios son un UUID que hace de
// contraseña. El mensaje de error se escribe recortado; ojo, porque un error de Postgres
// puede citar el valor que lo provocó.

const MAX_MESSAGE = 500;
const MAX_STACK_LINES = 10;

// UUID, tokens hex o base64url: nada de esto es una palabra de una ruta.
const OPAQUE_SEGMENT = /^[A-Za-z0-9_-]{20,}$/;

function safePath(path: string): string {
  const pathname = path.split(/[?#]/, 1)[0];
  return pathname
    .split("/")
    .map((segment) => (OPAQUE_SEGMENT.test(segment) ? ":id" : segment))
    .join("/");
}

function describe(err: unknown) {
  if (err instanceof Error) {
    const digest = (err as Error & { digest?: unknown }).digest;
    return {
      name: err.name,
      message: err.message.slice(0, MAX_MESSAGE),
      digest: typeof digest === "string" ? digest : undefined,
      stack: err.stack
        ?.split("\n")
        .slice(0, MAX_STACK_LINES)
        .join("\n"),
    };
  }
  return { name: typeof err, message: String(err).slice(0, MAX_MESSAGE) };
}

// Una vez por instancia del servidor, antes de atender peticiones: una línea JSON de
// error por cada variable de entorno obligatoria que falte (catálogo en src/lib/env.ts).
// No lanza nunca: un register() que falla tumba el arranque, y sin una variable lo
// demás tiene que seguir funcionando. Import dinámico para no cargar el catálogo en
// el runtime edge (que aquí no se usa) ni en los tests de onRequestError.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { reportMissingEnv } = await import("./lib/env");
    reportMissingEnv();
  } catch (err) {
    console.error(
      JSON.stringify({ level: "error", msg: "env_check_failed", ...describe(err) })
    );
  }
}

export const onRequestError: Instrumentation.onRequestError = (
  err,
  request,
  context
) => {
  console.error(
    JSON.stringify({
      level: "error",
      msg: "request_error",
      method: request.method,
      path: safePath(request.path),
      route: context.routePath,
      routeType: context.routeType,
      renderSource: context.renderSource,
      runtime: process.env.NEXT_RUNTIME,
      ...describe(err),
    })
  );
};
