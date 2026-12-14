// Crons de recordatorios, sesiones y mensajes con Supabase, Resend y push simulados. Sin
// base de datos, sin red, sin dependencias: node scripts/test-crons.mjs
//
// Lo que se prueba:
// - si falla una consulta, un envío o la escritura que lo deja registrado, el cron responde
//   500 (para que se vea en Vercel) y sigue con los demás elementos;
// - recordatorios y sesiones reclaman la marca ANTES de enviar: relanzar el cron, o dos
//   pasadas a la vez, no repite ningún correo; si el envío falla, la marca se deshace y el
//   siguiente pase lo reintenta (auditoría A10);
// - los correos salen por la API batch de Resend, en lotes de 100;
// - sesiones respeta booking_settings.reminder_hours de cada negocio;
// - las lecturas grandes van por páginas: PostgREST corta en max_rows (1000) sin avisar.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Module, { createRequire } from 'node:module';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const realRequire = createRequire(import.meta.url);

// --- Supabase simulado: cada consulta se resuelve con db.respond(q) y queda en db.calls --
const db = { calls: [], respond: () => ({ data: null, error: null }) };
function query(table) {
  const q = { table, op: 'select', filters: {}, payload: undefined, options: undefined, returning: undefined };
  const b = {
    select(cols) {
      if (q.op === 'select') q.columns = cols;
      else q.returning = cols;
      return b;
    },
    update(p) { q.op = 'update'; q.payload = p; return b; },
    insert(p) { q.op = 'insert'; q.payload = p; return b; },
    upsert(p, o) { q.op = 'upsert'; q.payload = p; q.options = o; return b; },
    delete() { q.op = 'delete'; return b; },
    eq(k, v) { q.filters[k] = v; return b; },
    neq(k, v) { q.filters[`${k}!=`] = v; return b; },
    is(k, v) { q.filters[k] = v; return b; },
    gt(k, v) { q.filters[`${k}>`] = v; return b; },
    lte(k, v) { q.filters[`${k}<=`] = v; return b; },
    in(k, v) { q.filters[k] = v; return b; },
    order() { return b; },
    limit(n) { q.limit = n; return b; },
    single() { return b; },
    then(res, rej) {
      db.calls.push(q);
      return Promise.resolve().then(() => db.respond(q)).then(res, rej);
    },
  };
  return b;
}
const admin = { from: query };

// Una página como la daría PostgREST: orden de id, después del cursor `id>` y hasta `limit`
// (que es lo que pide el cron; el max_rows real lo simula la cola de páginas del test).
function pagina(rows, q) {
  const after = q.filters['id>'];
  return [...rows]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .filter((r) => after === undefined || r.id > after)
    .slice(0, q.limit ?? Infinity);
}

const outbox = { pushes: [] };
const mocks = {
  '@/lib/supabase/admin': { adminClient: () => admin },
  '@/lib/cron': { isCronRequest: () => true },
  '@/lib/push': { sendPushToUsers: async (ids) => { outbox.pushes.push(ids); return 0; } },
  'next/server': { NextResponse: { json: (body, init) => ({ status: init?.status ?? 200, body }) } },
};

function load(file) {
  const abs = path.resolve(root, file);
  const out = ts.transpileModule(fs.readFileSync(abs, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = new Module(abs);
  // Lo que no está simulado y es del repo (@/lib/dates, @/lib/email-batch…) se transpila igual
  mod.require = (spec) => {
    if (spec in mocks) return mocks[spec];
    if (spec.startsWith('@/')) return load(path.join('src', spec.slice(2)) + '.ts');
    if (spec.startsWith('.')) return load(path.join(path.dirname(path.relative(root, abs)), spec) + '.ts');
    return realRequire(spec);
  };
  mod._compile(out, abs);
  return mod.exports;
}

// --- Resend simulado: cada petición gasta la siguiente respuesta de la cola ---------------
// 'ok' | 'error' (422 de validación) | 'throw' (sin red) | '429' (límite de peticiones)
let resendQueue = [];
let resendCalls = [];
globalThis.fetch = async (url, init) => {
  const emails = JSON.parse(init.body);
  resendCalls.push({ url, emails });
  const next = resendQueue.shift() ?? 'ok';
  if (next === 'throw') throw new TypeError('fetch failed');
  const headers = { get: (k) => (k.toLowerCase() === 'retry-after' && next === '429' ? '0' : null) };
  if (next === '429') return { ok: false, status: 429, headers, json: async () => ({ message: 'Too many requests' }) };
  if (next === 'error') {
    return { ok: false, status: 422, headers, json: async () => ({ statusCode: 422, name: 'validation_error', message: 'Invalid `to` field' }) };
  }
  return { ok: true, status: 200, headers, json: async () => ({ data: emails.map((_, i) => ({ id: `re_${i}` })) }) };
};
const enviados = () => resendCalls.flatMap((c) => c.emails);

process.env.RESEND_API_KEY = 'clave-de-prueba';
const recordatorios = load('src/app/api/cron/recordatorios/route.ts');
const sesionesRoute = load('src/app/api/cron/sesiones/route.ts');
const mensajesRoute = load('src/app/api/cron/mensajes/route.ts');
const emailBatch = load('src/lib/email-batch.ts');
const { localToday } = load('src/lib/dates.ts');

// accounts la leen recordatorios y sesiones para el host de cada negocio (A9). Va aparte
// para no repetirla en cada simulación: acc1 tiene slug, acc2 dominio propio, y
// accountsError simula que la lectura falla (el enlace cae a enuno.app).
let accountsError = null;
const cuentas = [
  { id: 'acc1', slug: 'ana', custom_domain: null },
  { id: 'acc2', slug: 'luis', custom_domain: 'coach-luis.es' },
];
function reset(respond) {
  db.calls = [];
  db.respond = (q) => {
    if (q.table === 'accounts' && q.op === 'select') {
      if (accountsError) return { data: null, error: accountsError };
      return { data: cuentas.filter((c) => q.filters.id.includes(c.id)), error: null };
    }
    return respond(q);
  };
  outbox.pushes = [];
  resendQueue = [];
  resendCalls = [];
}

// --- maxDuration --------------------------------------------------------------------------
for (const cron of ['recordatorios', 'sesiones', 'mensajes', 'riesgo', 'logros']) {
  const src = fs.readFileSync(path.join(root, `src/app/api/cron/${cron}/route.ts`), 'utf8');
  assert.match(src, /^export const maxDuration = \d+;$/m, `${cron} exporta maxDuration`);
}

// --- email-batch --------------------------------------------------------------------------
assert.deepEqual(emailBatch.chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
assert.equal(emailBatch.chunk(Array.from({ length: 250 }), 100).map((c) => c.length).join(','), '100,100,50');
assert.deepEqual(emailBatch.chunk([]), []);
for (const ok of ['ana@test.es', 'a.b+c@sub.dominio.com']) assert.ok(emailBatch.isPlausibleEmail(ok), ok);
for (const ko of ['', null, undefined, 'ana', 'ana@test', 'ana @test.es', 'ana@test.es,otro@test.es', '<ana@test.es>']) {
  assert.ok(!emailBatch.isPlausibleEmail(ko), String(ko));
}

reset(() => ({ data: null, error: null }));
let b = await emailBatch.sendEmailBatch([{ to: 'a@test.es', subject: 'S', html: '<p>h</p>' }]);
assert.equal(b.ok, true);
assert.equal(resendCalls[0].url, 'https://api.resend.com/emails/batch');
assert.deepEqual(resendCalls[0].emails, [{ from: 'EnUno <enuno@entellya.com>', to: ['a@test.es'], subject: 'S', html: '<p>h</p>' }]);

reset(() => ({ data: null, error: null }));
resendQueue = ['429', 'ok'];
b = await emailBatch.sendEmailBatch([{ to: 'a@test.es', subject: 'S', html: 'h' }]);
assert.equal(b.ok, true, 'un 429 se reintenta tras el Retry-After');
assert.equal(resendCalls.length, 2);

reset(() => ({ data: null, error: null }));
resendQueue = ['429', '429', '429'];
b = await emailBatch.sendEmailBatch([{ to: 'a@test.es', subject: 'S', html: 'h' }]);
assert.equal(b.ok, false, 'pero no indefinidamente');
assert.equal(b.status, 429);
assert.equal(resendCalls.length, 3);

reset(() => ({ data: null, error: null }));
resendQueue = ['error'];
b = await emailBatch.sendEmailBatch([{ to: 'a@test.es', subject: 'S', html: 'h' }]);
assert.deepEqual(b, { ok: false, status: 422, error: 'Invalid `to` field' });

resendQueue = ['throw'];
b = await emailBatch.sendEmailBatch([{ to: 'a@test.es', subject: 'S', html: 'h' }]);
assert.deepEqual(b, { ok: false, status: null, error: 'fetch failed' }, 'sin red no lanza: devuelve el fallo');

b = await emailBatch.sendEmailBatch(Array.from({ length: 101 }, () => ({ to: 'a@test.es', subject: 'S', html: 'h' })));
assert.equal(b.ok, false, 'más de 100 no se manda');

// --- recordatorios ------------------------------------------------------------------------
const today = localToday();
let seq = 0;
const sesionHoy = (clientId, title, email = `${clientId}@test.es`, accountId = 'acc1') => ({
  id: `s${String(++seq).padStart(6, '0')}`,
  title,
  clients: { id: clientId, account_id: accountId, full_name: `Nombre${clientId} Apellido`, email },
});
const sesionesHoy = [
  sesionHoy('c1', 'Pierna', 'ana@test.es'),
  sesionHoy('c1', 'Core', 'ana@test.es'),
  sesionHoy('c2', 'Torso', 'luis@test.es', 'acc2'),
];

// reminder_sends simulada, con el índice único (client_id, kind, day) de la migración
let marcas = new Map();
let nextMark = 0;
const recordatoriosDb = ({ sessions = sesionesHoy, thaw = null, sessionsError = null, claim = null, unmark = null } = {}) => (q) => {
  if (q.table === 'clients' && q.op === 'update') return { data: null, error: thaw };
  if (q.table === 'client_sessions') {
    assert.equal(q.limit, 1000, 'por páginas de 1000');
    return sessionsError ? { data: null, error: sessionsError } : { data: pagina(sessions, q), error: null };
  }
  if (q.table === 'reminder_sends' && q.op === 'upsert') {
    assert.deepEqual(q.options, { onConflict: 'client_id,kind,day', ignoreDuplicates: true });
    if (claim) return { data: null, error: claim };
    const inserted = [];
    for (const row of q.payload) {
      const key = `${row.client_id}|${row.kind}|${row.day}`;
      if (marcas.has(key)) continue; // on conflict do nothing: no vuelve
      const id = `m${++nextMark}`;
      marcas.set(key, { id, ...row });
      inserted.push({ id, client_id: row.client_id });
    }
    return { data: inserted, error: null };
  }
  if (q.table === 'reminder_sends' && q.op === 'delete') {
    if (unmark) return { data: null, error: unmark };
    for (const [key, m] of marcas) if (q.filters.id.includes(m.id)) marcas.delete(key);
    return { data: null, error: null };
  }
  throw new Error(`consulta inesperada a ${q.table} (${q.op})`);
};
const resetMarcas = () => { marcas = new Map(); };

resetMarcas();
reset(recordatoriosDb());
let r = await recordatorios.GET({});
assert.equal(r.status, 200, 'todo bien: 200');
assert.deepEqual(r.body, { clients: 2, sent: 2, failed: 0, already_sent: 0 });
assert.equal(resendCalls.length, 1, 'los dos correos en UNA petición batch');
assert.deepEqual(enviados().map((e) => e.to[0]), ['ana@test.es', 'luis@test.es']);
assert.equal(enviados()[0].subject, 'Nombrec1, hoy toca entrenar 💪', 'la plantilla de siempre');
assert.match(enviados()[0].html, /<li><b>Pierna<\/b><\/li><li><b>Core<\/b><\/li>/, 'con las sesiones del cliente');
assert.match(enviados()[0].html, /href="https:\/\/ana\.enuno\.app\/app"/, 'el enlace va al host del negocio (slug)');
assert.match(enviados()[1].html, /href="https:\/\/coach-luis\.es\/app"/, 'o a su dominio propio');
assert.doesNotMatch(enviados()[0].html, /enuno\.vercel\.app/);
assert.deepEqual(
  [...marcas.values()].map(({ account_id, client_id, kind, day }) => ({ account_id, client_id, kind, day })),
  [
    { account_id: 'acc1', client_id: 'c1', kind: 'sesiones_del_dia', day: today },
    { account_id: 'acc2', client_id: 'c2', kind: 'sesiones_del_dia', day: today },
  ],
  'una marca por cliente y día, con el negocio de cada cliente'
);

// relanzar el cron el mismo día: no se repite nada
reset(recordatoriosDb());
r = await recordatorios.GET({});
assert.equal(r.status, 200);
assert.deepEqual(r.body, { clients: 2, sent: 0, failed: 0, already_sent: 2 }, 'relanzar no repite el correo');
assert.equal(resendCalls.length, 0, 'ni llama a Resend');

// dos pasadas a la vez se reparten los clientes
resetMarcas();
reset(recordatoriosDb());
const [r1, r2] = await Promise.all([recordatorios.GET({}), recordatorios.GET({})]);
assert.equal(r1.body.sent + r2.body.sent, 2, 'dos pasadas simultáneas: cada correo sale una vez');
assert.equal(enviados().length, 2);

// Resend rechaza el lote: 500, se deshacen las marcas y el siguiente pase lo manda
resetMarcas();
reset(recordatoriosDb());
resendQueue = ['error'];
r = await recordatorios.GET({});
assert.equal(r.status, 500, 'Resend rechaza el lote: 500');
assert.equal(r.body.sent, 0);
assert.equal(r.body.failed, 2);
assert.deepEqual(r.body.errors, ['resend 422: Invalid `to` field']);
assert.equal(marcas.size, 0, 'las marcas del lote fallido se deshacen');
reset(recordatoriosDb());
r = await recordatorios.GET({});
assert.deepEqual(r.body, { clients: 2, sent: 2, failed: 0, already_sent: 0 }, 'el siguiente pase lo reintenta');

// sin red: igual
resetMarcas();
reset(recordatoriosDb());
resendQueue = ['throw'];
r = await recordatorios.GET({});
assert.equal(r.status, 500, 'sin red: 500');
assert.equal(r.body.failed, 2);
assert.equal(marcas.size, 0, 'sin red también se deshacen');

// no se puede deshacer la marca: ese cliente se queda sin recordatorio hoy, pero no se duplica
resetMarcas();
reset(recordatoriosDb({ unmark: { message: 'base caída' } }));
resendQueue = ['error'];
r = await recordatorios.GET({});
assert.equal(r.status, 500);
assert.equal(r.body.unmark_failed, 2);
assert.ok(r.body.errors.includes('deshacer marcas: base caída'));
reset(recordatoriosDb());
r = await recordatorios.GET({});
assert.equal(r.body.sent, 0, 'con la marca puesta no se reenvía: mejor perderlo que duplicarlo');

// no se puede reclamar: no se manda nada
resetMarcas();
reset(recordatoriosDb({ claim: { message: 'no existe reminder_sends' } }));
r = await recordatorios.GET({});
assert.equal(r.status, 500, 'sin marca no se manda');
assert.deepEqual(r.body, { clients: 2, sent: 0, failed: 2, already_sent: 0, errors: ['reclamar: no existe reminder_sends'] });
assert.equal(resendCalls.length, 0);

// lotes de 100: el segundo falla y solo ese se reintenta
const muchas = Array.from({ length: 250 }, (_, i) => sesionHoy(`k${String(i).padStart(3, '0')}`, 'Full body'));
resetMarcas();
reset(recordatoriosDb({ sessions: muchas }));
resendQueue = ['ok', 'error', 'ok'];
r = await recordatorios.GET({});
assert.equal(r.status, 500);
assert.deepEqual(resendCalls.map((c) => c.emails.length), [100, 100, 50], 'lotes de 100');
assert.equal(r.body.sent, 150);
assert.equal(r.body.failed, 100);
assert.equal(marcas.size, 150, 'solo se deshacen las del lote que falló');
reset(recordatoriosDb({ sessions: muchas }));
r = await recordatorios.GET({});
assert.deepEqual(r.body, { clients: 250, sent: 100, failed: 0, already_sent: 150 }, 'al relanzar sale solo el lote que falló');
assert.deepEqual(resendCalls.map((c) => c.emails.length), [100]);
assert.equal(enviados()[0].to[0], 'k100@test.es');

// más de 1000 sesiones hoy: antes PostgREST devolvía 1000 y el resto no recibía nada
const dosMilQuinientas = Array.from({ length: 2500 }, (_, i) => sesionHoy(`p${String(i).padStart(4, '0')}`, 'Pierna'));
resetMarcas();
reset(recordatoriosDb({ sessions: dosMilQuinientas }));
r = await recordatorios.GET({});
assert.deepEqual(r.body, { clients: 2500, sent: 2500, failed: 0, already_sent: 0 }, 'se leen todas, página a página');
assert.equal(db.calls.filter((q) => q.table === 'client_sessions').length, 4, '3 páginas llenas y una vacía');
assert.equal(resendCalls.length, 25);

// un email imposible no entra en el lote (Resend lo rechazaría entero)
resetMarcas();
reset(recordatoriosDb({ sessions: [...sesionesHoy, sesionHoy('c3', 'Pierna', 'esto no es un email')] }));
r = await recordatorios.GET({});
assert.equal(r.status, 200);
assert.deepEqual(r.body, { clients: 3, sent: 2, failed: 0, already_sent: 0, invalid_email: 1 });
assert.ok(!enviados().some((e) => e.to[0] === 'esto no es un email'));

reset(recordatoriosDb({ sessionsError: { message: 'boom' } }));
r = await recordatorios.GET({});
assert.equal(r.status, 500, 'si falla la consulta de sesiones: 500, no «0 enviados»');
assert.equal(r.body.error, 'boom');

resetMarcas();
reset(recordatoriosDb({ thaw: { message: 'no se pudo descongelar' } }));
r = await recordatorios.GET({});
assert.equal(r.status, 500, 'si falla el descongelado: 500');
assert.equal(r.body.sent, 2, 'pero los recordatorios salen igual');
assert.equal(r.body.thaw_error, 'no se pudo descongelar');

// --- sesiones -----------------------------------------------------------------------------
const enHoras = (h) => new Date(Date.now() + h * 3_600_000).toISOString();
const reserva = (id, email, { horas = 10, account = 'acc1', userId = `u-${id}` } = {}) => ({
  id,
  account_id: account,
  clients: { full_name: 'Ana Pérez', email, status: 'activo', user_id: userId },
  group_sessions: { title: 'HIIT', starts_at: enHoras(horas), duration_min: 45, kind: 'presencial', location: 'Sala 1', meet_link: null, canceled_at: null },
});

// session_bookings simulada: reminder_sent_at por reserva
let reservas = [];
const sesionesDb = ({ settings = [], settingsError = null, bookingsError = null, claim = null, unmark = null } = {}) => (q) => {
  if (q.table === 'booking_settings') {
    assert.equal(q.filters['reminder_hours!='], 24, 'solo lee los negocios que cambiaron la antelación');
    return settingsError ? { data: null, error: settingsError } : { data: settings, error: null };
  }
  if (q.table === 'session_bookings' && q.op === 'select') {
    if (bookingsError) return { data: null, error: bookingsError };
    assert.equal(q.limit, 1000, 'por páginas de 1000');
    const until = Date.parse(q.filters['group_sessions.starts_at<=']);
    return {
      data: pagina(reservas.filter((x) => !x.reminder_sent_at && Date.parse(x.group_sessions.starts_at) <= until), q),
      error: null,
    };
  }
  if (q.table === 'session_bookings' && q.op === 'update' && q.payload.reminder_sent_at) {
    // reclamar: update … where id in (…) and reminder_sent_at is null returning id
    assert.equal(q.filters.reminder_sent_at, null);
    assert.equal(q.returning, 'id');
    if (claim) return { data: null, error: claim };
    const got = reservas.filter((x) => q.filters.id.includes(x.id) && !x.reminder_sent_at);
    for (const x of got) x.reminder_sent_at = q.payload.reminder_sent_at;
    return { data: got.map((x) => ({ id: x.id })), error: null };
  }
  if (q.table === 'session_bookings' && q.op === 'update' && q.payload.reminder_sent_at === null) {
    if (unmark) return { data: null, error: unmark };
    for (const x of reservas) if (q.filters.id.includes(x.id)) x.reminder_sent_at = null;
    return { data: null, error: null };
  }
  throw new Error(`consulta inesperada a ${q.table} (${q.op})`);
};
const marcadas = () => reservas.filter((x) => x.reminder_sent_at).map((x) => x.id);

reservas = [reserva('b1', 'a@test.es'), reserva('b2', 'b@test.es')];
reset(sesionesDb());
r = await sesionesRoute.GET({});
assert.equal(r.status, 200, 'todo bien: 200');
assert.deepEqual(r.body, { due: 2, sent: 2, failed: 0, already_sent: 0 });
assert.deepEqual(marcadas(), ['b1', 'b2']);
assert.equal(resendCalls.length, 1, 'un lote');
assert.equal(enviados()[0].subject, 'Ana, recuerda tu sesión: HIIT', 'la plantilla de siempre');
assert.match(enviados()[0].html, /<p>Lugar: Sala 1<\/p>/);
assert.deepEqual(outbox.pushes, [['u-b1'], ['u-b2']], 'y el push de cada una');
assert.match(enviados()[0].html, /href="https:\/\/ana\.enuno\.app\/app\/reservas"/, 'reservas en el host del negocio');

reset(sesionesDb());
r = await sesionesRoute.GET({});
assert.deepEqual(r.body, { due: 0, sent: 0, failed: 0, already_sent: 0 }, 'a la hora siguiente no se repite');

// otra pasada que reclamó antes (entre la lectura y el update) se queda con la reserva
reservas = [reserva('b1', 'a@test.es'), reserva('b2', 'b@test.es')];
reset((q) => {
  if (q.table === 'session_bookings' && q.op === 'select') {
    const data = sesionesDb()(q).data;
    reservas[0].reminder_sent_at = new Date().toISOString(); // la otra pasada marca b1
    return { data, error: null };
  }
  return sesionesDb()(q);
});
r = await sesionesRoute.GET({});
assert.deepEqual(r.body, { due: 2, sent: 1, failed: 0, already_sent: 1 }, 'lo que reclamó otra pasada no se manda dos veces');
assert.deepEqual(enviados().map((e) => e.to[0]), ['b@test.es']);

// Resend falla: 500 y se quita la marca para reintentarlo la hora siguiente
reservas = [reserva('b1', 'a@test.es'), reserva('b2', 'b@test.es')];
reset(sesionesDb());
resendQueue = ['throw'];
r = await sesionesRoute.GET({});
assert.equal(r.status, 500, 'sin red: 500');
assert.equal(r.body.sent, 0);
assert.equal(r.body.failed, 2);
assert.deepEqual(marcadas(), [], 'se deshace la marca');
assert.equal(outbox.pushes.length, 0, 'sin correo, tampoco push');
reset(sesionesDb());
r = await sesionesRoute.GET({});
assert.equal(r.body.sent, 2, 'la hora siguiente sale');

// no se puede deshacer: no se repite (queda marcada)
reservas = [reserva('b1', 'a@test.es')];
reset(sesionesDb({ unmark: { message: 'base caída' } }));
resendQueue = ['error'];
r = await sesionesRoute.GET({});
assert.equal(r.status, 500);
assert.equal(r.body.unmark_failed, 1);
assert.deepEqual(marcadas(), ['b1']);

// no se puede reclamar: no se manda nada
reservas = [reserva('b1', 'a@test.es'), reserva('b2', 'b@test.es')];
reset(sesionesDb({ claim: { message: 'no se pudo marcar' } }));
r = await sesionesRoute.GET({});
assert.equal(r.status, 500, 'si no se puede marcar (se repetiría): 500 y nada enviado');
assert.deepEqual(r.body, { due: 2, sent: 0, failed: 2, already_sent: 0, errors: ['reclamar: no se pudo marcar'] });
assert.equal(resendCalls.length, 0);

reset(sesionesDb({ bookingsError: { message: 'boom' } }));
r = await sesionesRoute.GET({});
assert.equal(r.status, 500, 'si falla la consulta de reservas: 500, no «0 enviados»');
assert.equal(r.body.error, 'boom');
assert.equal(resendCalls.length, 0);

reset(sesionesDb({ settingsError: { message: 'sin ajustes' } }));
r = await sesionesRoute.GET({});
assert.equal(r.status, 500, 'si no se sabe la antelación de cada negocio, no se manda nada');
assert.equal(r.body.step, 'booking_settings');
assert.equal(resendCalls.length, 0);

// booking_settings.reminder_hours de cada negocio: acc2 avisa con 2 h, acc3 con 48 h
reservas = [
  reserva('d24', 'a@test.es', { horas: 10 }), // acc1, de serie (24 h): toca
  reserva('d30', 'b@test.es', { horas: 30 }), // acc1: aún no
  reserva('p1', 'c@test.es', { horas: 1, account: 'acc2' }), // acc2 (2 h): toca
  reserva('p5', 'd@test.es', { horas: 5, account: 'acc2' }), // acc2: aún no, aunque esté en 24 h
  reserva('l40', 'e@test.es', { horas: 40, account: 'acc3' }), // acc3 (48 h): toca
];
reset(sesionesDb({ settings: [{ account_id: 'acc2', reminder_hours: 2 }, { account_id: 'acc3', reminder_hours: 48 }] }));
r = await sesionesRoute.GET({});
assert.equal(r.status, 200);
assert.deepEqual(r.body, { due: 3, sent: 3, failed: 0, already_sent: 0 });
assert.deepEqual(marcadas().sort(), ['d24', 'l40', 'p1'], 'cada reserva con la antelación de su negocio');
const select = db.calls.find((q) => q.table === 'session_bookings' && q.op === 'select');
assert.ok(
  Date.parse(select.filters['group_sessions.starts_at<=']) > Date.now() + 47 * 3_600_000,
  'la consulta llega hasta la antelación más larga'
);

// sin email no cuenta; con uno imposible, se queda fuera del lote y se cuenta
reservas = [reserva('b1', 'a@test.es'), reserva('b2', null), reserva('b3', 'nada')];
reset(sesionesDb());
r = await sesionesRoute.GET({});
assert.deepEqual(r.body, { due: 3, sent: 1, failed: 0, already_sent: 0, invalid_email: 1 });

// --- correos: datos del coach escapados y enlaces que caen a enuno.app (P3, A9) ----------
{
  const raro = reserva('bx', 'x@test.es');
  raro.clients.full_name = '<b>Eva</b> Ruiz';
  raro.group_sessions = { ...raro.group_sessions, title: 'HIIT <script>alert(1)</script>', kind: 'online', meet_link: 'javascript:alert(1)' };
  reservas = [raro];
  reset(sesionesDb());
  r = await sesionesRoute.GET({});
  assert.equal(r.status, 200);
  const html = enviados()[0].html;
  assert.doesNotMatch(html, /<script>|<b>Eva<\/b>/, 'nombre y título escapados');
  assert.match(html, /HIIT &#60;script&#62;/);
  assert.doesNotMatch(html, /javascript:/, 'un enlace de Meet que no es http(s) no llega al correo');

  const online = reserva('by', 'y@test.es');
  online.group_sessions = { ...online.group_sessions, kind: 'online', meet_link: 'https://meet.google.com/abc-defg-hij?a=1&b=2' };
  reservas = [online];
  reset(sesionesDb());
  await sesionesRoute.GET({});
  assert.match(enviados()[0].html, /<a href="https:\/\/meet\.google\.com\/abc-defg-hij\?a=1&#38;b=2">/, 'Meet https sí, con & escapado');

  accountsError = { message: 'accounts caída' };
  reservas = [reserva('bz', 'z@test.es')];
  reset(sesionesDb());
  r = await sesionesRoute.GET({});
  assert.equal(r.status, 200, 'sin poder leer el negocio, el aviso sale igual');
  assert.match(enviados()[0].html, /href="https:\/\/enuno\.app\/app\/reservas"/, 'con el enlace a enuno.app');
  resetMarcas();
  reset(recordatoriosDb());
  r = await recordatorios.GET({});
  assert.equal(r.status, 200);
  assert.match(enviados()[0].html, /href="https:\/\/enuno\.app\/app"/);
  accountsError = null;
}

// --- mensajes -----------------------------------------------------------------------------
// Programa de 1 semana en bucle: cualquier día toca la semana 1 (el filtro por día de la
// semana lo hace la consulta, que aquí está simulada).
const asignacion = (id = 'cp1', clientId = 'c1') => ({
  id, account_id: 'acc1', client_id: clientId, program_id: 'p1', start_date: '2026-01-05',
  clients: { status: 'activo', coach_id: 'coach1', user_id: `u-${clientId}` },
  programs: { weeks: 1, rolling: true },
});
const mensajesDb = ({ fallo = {}, hilo = true, asignaciones = [asignacion()], mensajes = [{ id: 'm1', program_id: 'p1', week: 1, weekday: 1, body: 'Hola' }] } = {}) => (q) => {
  const err = (k) => (fallo[k] ? { data: null, error: { message: fallo[k] } } : null);
  if (q.table === 'client_programs') return err('client_programs') ?? { data: asignaciones, error: null };
  if (q.table === 'program_messages') return err('program_messages') ?? { data: mensajes, error: null };
  if (q.table === 'program_message_sends' && q.op === 'select') return err('sends') ?? { data: [], error: null };
  if (q.table === 'program_message_sends' && q.op === 'insert') return err('send_insert') ?? { data: null, error: null };
  if (q.table === 'chat_threads' && q.op === 'select') {
    return err('chat_threads') ?? { data: hilo ? q.filters.client_id.map((c) => ({ id: `t-${c}`, client_id: c })) : [], error: null };
  }
  if (q.table === 'chat_threads' && q.op === 'insert') return err('thread_insert') ?? { data: { id: `t-nuevo-${q.payload.client_id}` }, error: null };
  if (q.table === 'profiles') return err('profiles') ?? { data: [{ id: 'admin1', account_id: 'acc1' }], error: null };
  if (q.table === 'chat_thread_messages') return err('message') ?? { data: null, error: null };
  throw new Error(`consulta inesperada a ${q.table}`);
};
const escritos = () => db.calls.filter((q) => q.table === 'chat_thread_messages');

reset(mensajesDb());
r = await mensajesRoute.GET({});
assert.equal(r.status, 200, 'todo bien: 200');
assert.deepEqual(r.body, { due: 1, sent: 1, failed: 0 });
assert.equal(escritos()[0].payload.account_id, 'acc1', 'el mensaje lleva el negocio');
assert.equal(outbox.pushes.length, 1);

for (const paso of ['client_programs', 'program_messages', 'sends', 'chat_threads', 'profiles']) {
  reset(mensajesDb({ fallo: { [paso]: 'boom' } }));
  r = await mensajesRoute.GET({});
  assert.equal(r.status, 500, `si falla la consulta ${paso}: 500, no «0 enviados»`);
  assert.equal(r.body.error, 'boom');
  assert.equal(escritos().length, 0, `sin ${paso} no se escribe nada`);
}

reset(mensajesDb({ fallo: { message: 'no se pudo insertar' } }));
r = await mensajesRoute.GET({});
assert.equal(r.status, 500, 'un mensaje que no se inserta: 500');
assert.deepEqual(r.body, { due: 1, sent: 0, failed: 1 });

reset(mensajesDb({ hilo: false, fallo: { thread_insert: 'no se pudo crear el hilo' } }));
r = await mensajesRoute.GET({});
assert.equal(r.status, 500, 'sin hilo (no se pudo crear): cuenta como fallo');
assert.deepEqual(r.body, { due: 1, sent: 0, failed: 1 });

reset(mensajesDb({ fallo: { send_insert: 'sin registro' } }));
r = await mensajesRoute.GET({});
assert.equal(r.status, 500, 'si no queda registrado el envío (se repetiría mañana): 500');
assert.deepEqual(r.body, { due: 1, sent: 0, failed: 1 });

// Muchos clientes: las lecturas son una consulta por tabla (con `in`), no una por
// asignación; cada cliente con dos mensajes los recibe en orden y su registro va detrás.
const veinte = Array.from({ length: 20 }, (_, i) => asignacion(`cp${i}`, `c${i}`));
const dos = [
  { id: 'm1', program_id: 'p1', week: 1, weekday: 1, body: 'Primero' },
  { id: 'm2', program_id: 'p1', week: 1, weekday: 1, body: 'Segundo' },
];
reset(mensajesDb({ asignaciones: veinte, mensajes: dos, hilo: false }));
r = await mensajesRoute.GET({});
assert.equal(r.status, 200);
assert.deepEqual(r.body, { due: 40, sent: 40, failed: 0 });
const lecturas = db.calls.filter((q) => q.op === 'select').map((q) => q.table);
assert.deepEqual(
  lecturas.sort(),
  ['chat_threads', 'client_programs', 'profiles', 'program_message_sends', 'program_messages'],
  'una lectura por tabla, sea cual sea el número de asignaciones'
);
assert.equal(db.calls.filter((q) => q.table === 'chat_threads' && q.op === 'insert').length, 20, 'un hilo por cliente sin hilo');
for (let i = 0; i < 20; i++) {
  const delCliente = db.calls.filter(
    (q) => q.op === 'insert' &&
      ((q.table === 'chat_thread_messages' && q.payload.thread_id === `t-nuevo-c${i}`) ||
       (q.table === 'program_message_sends' && q.payload.assignment_id === `cp${i}`))
  );
  assert.deepEqual(
    delCliente.map((q) => q.payload.body ?? `registro ${q.payload.program_message_id}`),
    ['Primero', 'registro m1', 'Segundo', 'registro m2'],
    `c${i}: sus mensajes en orden, cada uno con su registro detrás`
  );
}

console.log('ok: recordatorios, sesiones y mensajes no repiten envíos, responden 500 si falla algo y siguen con el resto');
