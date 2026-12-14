import { NextResponse } from "next/server";

// Respuesta de un cron. Un 5xx deja además UNA línea JSON en el log (msg "cron_error"),
// con el mismo cuerpo: los logs de Vercel enseñan el código de estado pero no el cuerpo,
// así que sin esto un cron en rojo no dice por qué. Es el mismo formato que la línea
// "request_error" de src/instrumentation.ts, para filtrar las dos igual en un log drain.
export function cronResponse(
  cron: string,
  body: Record<string, unknown>,
  status = 200
) {
  if (status >= 500) {
    console.error(
      JSON.stringify({ level: "error", msg: "cron_error", cron, status, ...body })
    );
  }
  return NextResponse.json(body, { status });
}
