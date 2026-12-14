// Web push sin red ni base de datos: node scripts/test-push.mjs
//
// P3 de la auditoría de diciembre de 2026:
// - /api/push/mensaje solo avisa de un mensaje que existe, que escribió quien llama,
//   reciente y en un hilo suyo; y con el texto de la base, no con el de la petición.
// - lib/push.ts no hace POST a un endpoint que no sea de un servicio de push conocido
//   (SSRF): lo borra sin llamarlo.
// Supabase, web-push y el envío van simulados.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Module, { createRequire } from 'node:module';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const realRequire = createRequire(import.meta.url);

// --- Supabase simulado ----------------------------------------------------------------------
// Cada consulta se resuelve con db.respond({ who, table, filters }) y queda en db.calls.
const db = { calls: [], rpcs: [], respond: () => ({ data: null, error: null }), rpc: () => ({ data: true, error: null }) };
function client(who) {
  return {
    from(table) {
      const q = { who, table, filters: {}, select: '', op: 'select' };
      const run = () => { db.calls.push(q); return Promise.resolve(db.respond(q)); };
      const b = {
        select(cols) { q.select = cols; return b; },
        delete() { q.op = 'delete'; return b; },
        update(p) { q.op = 'update'; q.payload = p; return b; },
        eq(k, v) { q.filters[k] = v; return b; },
        is(k, v) { q.filters[k] = v; return b; },
        in(k, v) { q.filters[k] = v; return b; },
        maybeSingle: run,
        single: run,
        then(res, rej) { return run().then(res, rej); },
      };
      return b;
    },
    rpc(name, args) { db.rpcs.push({ who, name, args }); return Promise.resolve(db.rpc(name, args)); },
  };
}
let sessionUser = { id: 'autor' };
const session = { ...client('session'), auth: { getUser: async () => ({ data: { user: sessionUser } }) } };
const pushed = [];
const webpushCalls = [];
const mocks = {
  // Con la forma de web-push 4 (ESM, sin `default`): si lib/push.ts vuelve a importarlo
  // por defecto, esto falla aquí en vez de solo en `next build`.
  'web-push': {
    setVapidDetails() {},
    async sendNotification(sub) {
      webpushCalls.push(sub.endpoint);
      if (sub.endpoint.includes('caducada')) throw Object.assign(new Error('gone'), { statusCode: 410 });
    },
  },
  '@/lib/supabase/server': { createClient: async () => session },
  '@/lib/supabase/admin': { adminClient: () => client('admin') },
  '@/lib/push': { sendPushToUsers: async (ids, payload) => { pushed.push({ ids, payload }); return ids.length; } },
  'next/server': { NextResponse: { json: (body, init) => ({ status: init?.status ?? 200, body }) } },
};

const cache = new Map();
function load(file) {
  const abs = path.resolve(root, file);
  if (cache.has(abs)) return cache.get(abs).exports;
  const out = ts.transpileModule(fs.readFileSync(abs, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = new Module(abs);
  cache.set(abs, mod);
  mod.require = (spec) => {
    if (spec in mocks) return mocks[spec];
    if (spec.startsWith('@/')) return load(path.join('src', spec.slice(2)) + '.ts');
    if (spec.startsWith('.')) return load(path.join(path.dirname(path.relative(root, abs)), spec) + '.ts');
    return realRequire(spec);
  };
  mod._compile(out, abs);
  return mod.exports;
}

const route = load('src/app/api/push/mensaje/route.ts');
const post = (body) => route.POST({ json: async () => body });

const THREAD = 't0000000-0000-4000-8000-000000000001';
const ago = (ms) => new Date(Date.now() - ms).toISOString();
function world({ message = {}, thread = { kind: 'directo', client_id: 'c1', program_id: null, title: null } } = {}) {
  db.calls = [];
  db.rpcs = [];
  pushed.length = 0;
  sessionUser = { id: 'autor' };
  db.rpc = () => ({ data: true, error: null });
  db.respond = (q) => {
    if (q.table === 'chat_thread_messages') {
      // la lectura del mensaje va con la sesión, para que la RLS del hilo aplique
      assert.equal(q.who, 'session');
      return { data: message === null ? null : { thread_id: THREAD, author_id: 'autor', body: 'Texto guardado', created_at: ago(5_000), ...message } };
    }
    if (q.table === 'chat_threads') return { data: thread };
    if (q.table === 'clients' && q.filters.id) return { data: { user_id: 'cliente-user' } };
    if (q.table === 'clients') return { data: null };
    if (q.table === 'profiles') return { data: { full_name: 'Coach Ana' } };
    if (q.table === 'client_programs') return { data: [{ clients: { user_id: 'g1' } }, { clients: { user_id: 'autor' } }, { clients: { user_id: null } }] };
    throw new Error(`consulta inesperada: ${q.table}`);
  };
}

// 1. La petición antigua (texto libre) ya no vale --------------------------------------------
world();
for (const body of [{ thread_id: THREAD, body: 'Phishing a todo el hilo' }, {}, null, { message_id: '12' },
  { message_id: 0 }, { message_id: 1.5 }, { message_id: -3 }]) {
  const r = await post(body);
  assert.equal(r.status, 400, `cuerpo rechazado: ${JSON.stringify(body)}`);
}
assert.equal(pushed.length, 0);
assert.equal(db.calls.length, 0, 'sin tocar la base');

// 2. Sin sesión --------------------------------------------------------------------------------
world();
sessionUser = null;
assert.equal((await post({ message_id: 7 })).status, 401);

// 3. Mensaje que no existe o que la RLS no deja ver (hilo ajeno) -------------------------------
world({ message: null });
assert.deepEqual(await post({ message_id: 7 }), { status: 404, body: { error: 'not_found' } });
assert.equal(pushed.length, 0);

// 4. Mensaje de otro autor del mismo hilo -------------------------------------------------------
world({ message: { author_id: 'otro' } });
assert.equal((await post({ message_id: 7 })).status, 403, 'no se avisa en nombre de otro');
assert.equal(pushed.length, 0);

// 5. Mensaje viejo, o fechado en el futuro para estirar la ventana ------------------------------
world({ message: { created_at: ago(3 * 60_000) } });
assert.deepEqual(await post({ message_id: 7 }), { status: 409, body: { error: 'stale' } });
world({ message: { created_at: ago(-10 * 60_000) } });
assert.equal((await post({ message_id: 7 })).status, 409, 'created_at en el futuro');
world({ message: { created_at: 'no es una fecha' } });
assert.equal((await post({ message_id: 7 })).status, 409, 'fecha ilegible');
assert.equal(pushed.length, 0);

// 6. Ya no pertenece al hilo (can_access_thread) ------------------------------------------------
world();
db.rpc = (name, args) => {
  assert.deepEqual([name, args], ['can_access_thread', { p_thread: THREAD }], 'el hilo sale del mensaje');
  return { data: false, error: null };
};
assert.equal((await post({ message_id: 7 })).status, 403);
assert.equal(pushed.length, 0);

// 7. Fallo de la base: 500, no «sin permiso» ----------------------------------------------------
world();
db.rpc = () => ({ data: null, error: { message: 'boom' } });
assert.equal((await post({ message_id: 7 })).status, 500);

// 8. El caso bueno: avisa con el texto de la base al cliente del hilo ---------------------------
world();
let r = await post({ message_id: 7, body: 'texto de la petición, que se ignora', thread_id: 'otro' });
assert.deepEqual(r, { status: 200, body: { sent: 1 } });
assert.equal(db.calls.find((q) => q.table === 'chat_thread_messages').filters.id, 7);
assert.deepEqual(pushed, [{ ids: ['cliente-user'], payload: { title: 'Coach Ana', body: 'Texto guardado', url: '/app/mensajes', tag: `hilo-${THREAD}` } }]);

// adjunto sin texto y recorte a 140
world({ message: { body: '' } });
await post({ message_id: 8 });
assert.equal(pushed[0].payload.body, '📎 Nuevo adjunto');
world({ message: { body: 'x'.repeat(500) } });
await post({ message_id: 9 });
assert.equal(pushed[0].payload.body.length, 140);

// hilo de grupo: a los clientes del programa, menos el autor
world({ thread: { kind: 'grupo', client_id: null, program_id: 'p1', title: 'Reto' } });
r = await post({ message_id: 10 });
assert.deepEqual(pushed[0].ids, ['g1']);
assert.equal(pushed[0].payload.title, 'Coach Ana · Reto');


// --- Lista blanca de endpoints (SSRF) ---------------------------------------------------------
const { isAllowedPushEndpoint, endpointHost } = load('src/lib/push-endpoints.ts');
for (const ok of [
  'https://fcm.googleapis.com/fcm/send/dA1b:APA91bH',
  'https://fcm.googleapis.com/wp/dA1b',
  'https://updates.push.services.mozilla.com/wpush/v2/gAAAAA',
  'https://web.push.apple.com/QGuQyavXutnMH',
  'https://wns2-par02p.notify.windows.com/w/?token=BQYAAA',
  'https://FCM.googleapis.com:443/fcm/send/x',
]) assert.equal(isAllowedPushEndpoint(ok), true, `servicio de push: ${ok}`);
for (const bad of [
  'http://fcm.googleapis.com/fcm/send/x',              // sin TLS
  'https://fcm.googleapis.com:8443/fcm/send/x',        // otro puerto
  'https://user:pw@fcm.googleapis.com/x',              // con credenciales
  'https://fcm.googleapis.com.evil.com/x',             // sufijo falso
  'https://evilfcm.googleapis.com/x',
  'https://evil.com/#.push.apple.com',
  'https://evil.com/?h=fcm.googleapis.com',
  'https://notpush.apple.com/x',                       // sin el punto delante del sufijo
  'https://push.apple.com.evil.com/x',
  'https://169.254.169.254/latest/meta-data/',         // metadatos de la nube
  'https://localhost/x',
  'https://supabase.co/rest/v1/',
  'file:///etc/passwd',
  'no es una url',
  '',
  null,
  42,
]) assert.equal(isAllowedPushEndpoint(bad), false, `rechazado: ${bad}`);
assert.equal(endpointHost('https://wns2-par02p.notify.windows.com/w/?token=secreto'), 'wns2-par02p.notify.windows.com', 'al log va el host, no el token');
assert.equal(endpointHost('basura'), '?');

// --- sendPushToUsers: lo de fuera de la lista ni se llama, se borra ---------------------------
process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'pub';
process.env.VAPID_PRIVATE_KEY = 'priv';
const { sendPushToUsers } = load('src/lib/push.ts');
const warn = console.warn;
const warnings = [];
console.warn = (m) => warnings.push(m);
db.calls = [];
db.respond = (q) => {
  assert.equal(q.who, 'admin');
  if (q.op === 'select') return { data: [
    { id: 's1', endpoint: 'https://fcm.googleapis.com/fcm/send/ok', p256dh: 'k', auth: 'a' },
    { id: 's2', endpoint: 'http://10.0.0.5:8080/admin/borrar-todo', p256dh: 'k', auth: 'a' },
    { id: 's3', endpoint: 'https://web.push.apple.com/caducada', p256dh: 'k', auth: 'a' },
    { id: 's4', endpoint: 'https://internal.example/hook', p256dh: 'k', auth: 'a' },
  ], error: null };
  return { data: null, error: null };
};
const sent = await sendPushToUsers(['u1'], { title: 't', body: 'b', url: '/app' });
console.warn = warn;
assert.equal(sent, 1);
assert.deepEqual(webpushCalls, ['https://fcm.googleapis.com/fcm/send/ok', 'https://web.push.apple.com/caducada'],
  'solo se llama a servicios de push');
const del = db.calls.find((q) => q.op === 'delete');
assert.deepEqual([...del.filters.id].sort(), ['s2', 's3', 's4'], 'se borran las de fuera de la lista y la caducada');
assert.deepEqual(db.calls.find((q) => q.op === 'update').filters.id, ['s1']);
assert.ok(warnings.some((w) => w.includes('10.0.0.5:8080')) && !warnings.some((w) => w.includes('borrar-todo')),
  'el log dice el host, sin la ruta');

console.log('OK: /api/push/mensaje solo avisa de mensajes propios, recientes, de hilos propios y con el ' +
  'texto guardado; web push solo llama a FCM, Mozilla, Apple y WNS.');
