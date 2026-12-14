// Sin red, sin base de datos ni dependencias adicionales: node scripts/test-dates.mjs
// Fechas del negocio (src/lib/dates.ts): el día que ve alguien en Madrid no puede depender
// de la zona del proceso. Vercel corre en UTC y el navegador puede estar en cualquiera, así
// que todo se comprueba con varias TZ del proceso.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import Module from 'node:module';
import ts from 'typescript';
const filename = fileURLToPath(new URL('../src/lib/dates.ts', import.meta.url));
const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const loaded = new Module(filename);
loaded._compile(compiled, filename);
const {
  APP_TIME_ZONE, localDate, localToday, localDateTime, addDays, addMonths, mondayOf,
  startOfLocalDay, localDayRange,
} = loaded.exports;

const RealDate = Date;
// Congela el reloj: `new Date()` y `Date.now()` dan ese instante
function at(iso, fn) {
  const fixed = new RealDate(iso).getTime();
  globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [fixed])); }
    static now() { return fixed; }
  };
  try { return fn(); } finally { globalThis.Date = RealDate; }
}
const HOUR = 3_600_000;

function checks() {
  assert.equal(APP_TIME_ZONE, 'Europe/Madrid');

  // Invierno (UTC+1): a las 00:30 en Madrid en UTC aún son las 23:30 de ayer
  assert.equal(localDate(new Date('2026-01-15T22:30:00Z')), '2026-01-15'); // 23:30
  assert.equal(localDate(new Date('2026-01-15T23:30:00Z')), '2026-01-16'); // 00:30
  assert.equal(at('2026-01-15T23:30:00Z', () => localToday()), '2026-01-16');
  assert.equal(at('2026-01-15T22:30:00Z', () => localToday()), '2026-01-15');
  assert.equal(localDateTime(new Date('2026-01-15T23:30:00Z')), '2026-01-16T00:30');

  // Verano (UTC+2): el desfase dura hasta las 2:00
  assert.equal(localDate(new Date('2026-07-15T21:30:00Z')), '2026-07-15'); // 23:30
  assert.equal(localDate(new Date('2026-07-15T22:30:00Z')), '2026-07-16'); // 00:30
  assert.equal(localDate(new Date('2026-07-15T23:30:00Z')), '2026-07-16'); // 01:30
  assert.equal(at('2026-07-15T22:30:00Z', () => localToday()), '2026-07-16');
  assert.equal(localDateTime(new Date('2026-07-15T22:30:00Z')), '2026-07-16T00:30');

  // Un string es un instante (lo que devuelve un timestamptz), con o sin desfase
  assert.equal(localDate('2026-12-14T23:30:00+00:00'), '2026-12-15');
  assert.equal(localDate('2026-12-15T00:30:00+01:00'), '2026-12-15');
  // Y la zona se puede pasar: es por donde entraría accounts.timezone
  assert.equal(localDate(new Date('2026-01-16T03:30:00Z'), 'America/Mexico_City'), '2026-01-15');

  // Cambio de hora de primavera: 29-mar-2026, a las 2:00 pasan a ser las 3:00 (01:00 UTC)
  assert.equal(localDate(new Date('2026-03-28T22:30:00Z')), '2026-03-28'); // 23:30 CET
  assert.equal(localDate(new Date('2026-03-28T23:30:00Z')), '2026-03-29'); // 00:30 CET
  assert.equal(localDateTime(new Date('2026-03-29T00:59:00Z')), '2026-03-29T01:59');
  assert.equal(localDateTime(new Date('2026-03-29T01:00:00Z')), '2026-03-29T03:00');
  assert.equal(localDate(new Date('2026-03-29T21:30:00Z')), '2026-03-29'); // 23:30 CEST
  assert.equal(localDate(new Date('2026-03-29T22:30:00Z')), '2026-03-30'); // 00:30 CEST
  let r = localDayRange('2026-03-29');
  assert.equal(r.from.toISOString(), '2026-03-28T23:00:00.000Z');
  assert.equal(r.to.toISOString(), '2026-03-29T22:00:00.000Z');
  assert.equal(r.to - r.from, 23 * HOUR);
  assert.equal(addDays('2026-03-28', 1), '2026-03-29');
  assert.equal(addDays('2026-03-29', 1), '2026-03-30');
  assert.equal(addDays('2026-03-23', 7), '2026-03-30');

  // Cambio de hora de otoño: 25-oct-2026, a las 3:00 vuelven a ser las 2:00 (01:00 UTC)
  assert.equal(localDateTime(new Date('2026-10-25T00:30:00Z')), '2026-10-25T02:30'); // CEST
  assert.equal(localDateTime(new Date('2026-10-25T01:30:00Z')), '2026-10-25T02:30'); // CET, otra vez
  assert.equal(localDate(new Date('2026-10-24T21:30:00Z')), '2026-10-24'); // 23:30 CEST
  assert.equal(localDate(new Date('2026-10-24T22:30:00Z')), '2026-10-25'); // 00:30 CEST
  assert.equal(localDate(new Date('2026-10-25T22:30:00Z')), '2026-10-25'); // 23:30 CET
  assert.equal(localDate(new Date('2026-10-25T23:30:00Z')), '2026-10-26'); // 00:30 CET
  r = localDayRange('2026-10-25');
  assert.equal(r.from.toISOString(), '2026-10-24T22:00:00.000Z');
  assert.equal(r.to.toISOString(), '2026-10-25T23:00:00.000Z');
  assert.equal(r.to - r.from, 25 * HOUR);
  assert.equal(addDays('2026-10-25', 1), '2026-10-26');
  assert.equal(startOfLocalDay('2026-01-15').toISOString(), '2026-01-14T23:00:00.000Z');
  assert.equal(startOfLocalDay('2026-07-15').toISOString(), '2026-07-14T22:00:00.000Z');

  // Fin de mes
  assert.equal(localDate(new Date('2026-01-31T23:30:00Z')), '2026-02-01'); // 00:30 CET
  assert.equal(localDate(new Date('2026-04-30T22:30:00Z')), '2026-05-01'); // 00:30 CEST
  assert.equal(at('2026-04-30T22:30:00Z', () => localToday()), '2026-05-01');
  assert.equal(addDays('2026-01-31', 1), '2026-02-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29'); // bisiesto
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2026-03-31', -11), '2025-04-30');
  assert.equal(addMonths('2026-12-13', -11), '2026-01-13');

  // Fin de año
  assert.equal(localDate(new Date('2026-12-31T22:30:00Z')), '2026-12-31'); // 23:30 CET
  assert.equal(localDate(new Date('2026-12-31T23:30:00Z')), '2027-01-01'); // 00:30 CET
  assert.equal(at('2026-12-31T23:30:00Z', () => localToday()), '2027-01-01');
  assert.equal(localDateTime(new Date('2026-12-31T23:30:00Z')), '2027-01-01T00:30');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(addDays('2026-12-15', 30), '2027-01-14');
  assert.equal(addMonths('2026-12-15', 1), '2027-01-15');
  assert.equal(addMonths('2027-01-15', -1), '2026-12-15');
  r = localDayRange('2026-12-31');
  assert.equal(r.to.toISOString(), '2026-12-31T23:00:00.000Z');

  // Semana de lunes a domingo, también cruzando el año
  assert.equal(mondayOf('2026-12-13'), '2026-12-07'); // domingo
  assert.equal(mondayOf('2026-12-14'), '2026-12-14'); // lunes
  assert.equal(mondayOf('2027-01-01'), '2026-12-28'); // viernes
  assert.equal(mondayOf('2026-03-29'), '2026-03-23'); // domingo del cambio de hora

  // Un día mal escrito no se interpreta: falla, como toISOString() con una fecha inválida
  assert.throws(() => addDays('2026-1-5', 1), RangeError);
  assert.throws(() => mondayOf('2026-12-14T00:00:00Z'), RangeError);
}

// Como servidor en UTC (Vercel), como navegador en Madrid y desde zonas lejanas
for (const tz of ['UTC', 'Europe/Madrid', 'America/Mexico_City', 'Pacific/Kiritimati']) {
  process.env.TZ = tz;
  checks();
}

// startOfLocalDay en todo el año y en zonas con cambios raros: el instante cae en ese
// día y el milisegundo anterior en el de antes. Santiago cambia la hora a medianoche
// (ese día empieza a la 1:00), Lord Howe la cambia media hora, Chatham va a +12:45.
const zones = ['Europe/Madrid', 'Atlantic/Canary', 'America/Santiago', 'America/New_York',
  'Australia/Lord_Howe', 'Pacific/Chatham', 'Asia/Kolkata'];
for (const zone of zones) {
  for (let day = '2026-01-01'; day < '2027-01-01'; day = addDays(day, 1)) {
    const start = startOfLocalDay(day, zone).getTime();
    assert.equal(localDate(start, zone), day, `${zone} ${day}`);
    assert.equal(localDate(start - 1, zone), addDays(day, -1), `${zone} ${day} (ms anterior)`);
  }
}
const santiago = startOfLocalDay('2026-09-06', 'America/Santiago');
assert.equal(localDateTime(santiago, 'America/Santiago'), '2026-09-06T01:00');

console.log('OK: medianoche en invierno y verano, cambios de hora, fin de mes y de año, en 4 zonas de proceso.');
