/**
 * Fechas del negocio, independientes de la zona del servidor y del navegador.
 *
 * Vercel corre en UTC, y `new Date().toISOString().slice(0, 10)` da la fecha de
 * Greenwich: en Madrid, entre medianoche y la 1:00 (invierno) o las 2:00
 * (verano), eso todavía es ayer. Por eso hay una regla de ESLint que lo prohíbe
 * y manda aquí.
 *
 * Hay dos tipos de dato y no hay que mezclarlos:
 * - un *día* es un `string` `YYYY-MM-DD`: lo que guarda una columna `date` y lo
 *   que espera un `<input type="date">`. No tiene zona.
 * - un *instante* es un `Date`, o el ISO de un `timestamptz`: un punto en el
 *   tiempo.
 * Pasar de uno a otro exige una zona, y por eso solo se hace aquí. La
 * aritmética de días (`addDays`, `addMonths`, `mondayOf`) es de calendario y no
 * usa zona: sumar un día no depende de que ese día dure 23 o 25 horas.
 */

/**
 * La zona del negocio. Hoy es una para todos; cuando exista `accounts.timezone`,
 * quien la tenga a mano la pasa como último argumento y el resto no cambia.
 */
export const APP_TIME_ZONE = "Europe/Madrid";

type Parts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

const formatters = new Map<string, Intl.DateTimeFormat>();

// Lo que marca el reloj de `timeZone` en ese instante.
function wallClock(instant: Date, timeZone: string): Parts {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, f);
  }
  const p: Record<string, number> = {};
  for (const { type, value } of f.formatToParts(instant)) p[type] = Number(value);
  return p as Parts;
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

const formatDay = (year: number, month: number, day: number) =>
  `${pad(year, 4)}-${pad(month)}-${pad(day)}`;

// Un día como medianoche UTC: solo para hacer cuentas de calendario.
function parseDay(day: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) throw new RangeError(`Fecha no válida (se espera YYYY-MM-DD): ${day}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

const fromUTC = (d: Date) => formatDay(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());

/**
 * El día `YYYY-MM-DD` que marca el calendario de `timeZone` en ese instante.
 * Un `string` se lee como instante (el ISO de un `timestamptz`), no como día.
 */
export function localDate(instant: Date | string | number, timeZone = APP_TIME_ZONE): string {
  const p = wallClock(new Date(instant), timeZone);
  return formatDay(p.year, p.month, p.day);
}

/** Hoy, en el calendario del negocio. */
export function localToday(timeZone = APP_TIME_ZONE): string {
  return localDate(new Date(), timeZone);
}

/** Fecha y hora `YYYY-MM-DDTHH:mm` del reloj de `timeZone`: el formato de `<input type="datetime-local">`. */
export function localDateTime(instant: Date | string | number, timeZone = APP_TIME_ZONE): string {
  const p = wallClock(new Date(instant), timeZone);
  return `${formatDay(p.year, p.month, p.day)}T${pad(p.hour % 24)}:${pad(p.minute)}`;
}

/** Suma (o resta) días de calendario a un día `YYYY-MM-DD`. */
export function addDays(day: string, days: number): string {
  const d = parseDay(day);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUTC(d);
}

/**
 * Suma (o resta) meses de calendario. Si el día no existe en el mes de destino
 * se queda en el último: 31-ene + 1 = 28-feb, como `date + interval '1 month'`
 * en Postgres (y no 3-mar, que es lo que haría `Date#setMonth`).
 */
export function addMonths(day: string, months: number): string {
  const d = parseDay(day);
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return formatDay(first.getUTCFullYear(), first.getUTCMonth() + 1, Math.min(d.getUTCDate(), last));
}

/** El lunes de la semana (de lunes a domingo) a la que pertenece el día. */
export function mondayOf(day: string): string {
  return addDays(day, -((parseDay(day).getUTCDay() + 6) % 7));
}

// Cuánto adelanta el reloj de `timeZone` a UTC en ese instante, en ms.
function offsetAt(ms: number, timeZone: string): number {
  const p = wallClock(new Date(ms), timeZone);
  // `% 24`: algún motor viejo pinta la medianoche como 24:00 pese a h23
  return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/**
 * El instante en que empieza el día en `timeZone`. Para filtrar `timestamptz`
 * por días del negocio.
 */
export function startOfLocalDay(day: string, timeZone = APP_TIME_ZONE): Date {
  const midnight = parseDay(day).getTime();
  // El desfase de medianoche UTC puede no ser el de la medianoche local: se
  // prueba con los dos y gana el primer instante que ya cae en ese día. En
  // Madrid siempre coinciden (la hora cambia a la 1:00 UTC); en zonas que la
  // cambian a medianoche, el día empieza a la 1:00.
  const first = midnight - offsetAt(midnight, timeZone);
  const second = midnight - offsetAt(first, timeZone);
  const inDay = [first, second].filter((t) => localDate(t, timeZone) === day);
  return new Date(inDay.length ? Math.min(...inDay) : second);
}

/**
 * `[from, to)` del día en `timeZone` como instantes: `to` es el inicio del día
 * siguiente, porque un día puede durar 23 o 25 horas.
 */
export function localDayRange(day: string, timeZone = APP_TIME_ZONE) {
  return { from: startOfLocalDay(day, timeZone), to: startOfLocalDay(addDays(day, 1), timeZone) };
}
