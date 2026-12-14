// Sin red, sin base de datos ni dependencias adicionales: node scripts/test-oauth-csrf.mjs
// Carga las rutas reales de /api/google y los validadores de /auth/confirm con
// Supabase y fetch simulados (§12, §6 y N18 de las auditorías).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const realRequire = createRequire(import.meta.url);

// Transpila un .ts del repo y lo evalúa con un require que sirve los mocks primero
function load(rel, mocks = {}) {
  const filename = path.join(root, rel);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  const req = (spec) => {
    if (spec in mocks) return mocks[spec];
    if (spec.startsWith('./')) return load(path.join(path.dirname(rel), spec) + '.ts', mocks);
    return realRequire(spec);
  };
  new Function('require', 'module', 'exports', code)(req, mod, mod.exports);
  return mod.exports;
}

// --- /auth/confirm: type y next --------------------------------------------
const { safeNext, linkType } = load('src/app/auth/confirm/validate.ts');

assert.equal(linkType(null), 'magiclink'); // los enlaces de equipo y /ops siempre lo llevan; por si acaso
assert.equal(linkType('magiclink'), 'magiclink');
assert.equal(linkType('email'), 'email');
for (const bad of ['recovery', 'invite', 'signup', 'email_change', 'MAGICLINK', 'sms']) {
  assert.equal(linkType(bad), null, bad);
}

for (const ok of ['/panel', '/clientes/123?tab=pagos', '/ajustes#google', '/app']) {
  assert.equal(safeNext(ok), ok, ok);
}
assert.equal(safeNext('/x/../clientes'), '/clientes');
for (const bad of [
  undefined, null, '', 'panel', 'https://evil.test/panel', '//evil.test', '///evil.test',
  '/\\evil.test', '\\\\evil.test', '/\t/evil.test', '/\n/evil.test',
  '/api/google/connect', '/API/google/connect', '/api', '/%61pi/google/connect',
  '/x/../api/google/connect', '/%2e%2e/api/google/connect', '/auth/confirm?token_hash=x',
  '/%2F%2Fevil.test', '/%5Cevil.test', 'javascript:alert(1)', '/' + 'a'.repeat(600),
]) {
  assert.equal(safeNext(bad), '/panel', String(bad));
}

// --- /api/google: mocks ------------------------------------------------------
process.env.APP_URL = 'https://app.enuno.test';
process.env.GOOGLE_CLIENT_ID = 'cid';
process.env.GOOGLE_CLIENT_SECRET = 'secret';
process.env.GOOGLE_REDIRECT_URI = 'https://app.enuno.test/api/google/callback';

const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'coach@enuno.test' };
const ACCOUNT = '22222222-2222-4222-8222-222222222222';
let world;
function reset(over = {}) {
  world = {
    user: USER, account: ACCOUNT, accountError: null,
    existing: null, readError: null, upsertError: null,
    fetchCalls: [], upserts: [],
    tokenResponse: { access_token: 'at', refresh_token: 'rt', expires_in: 3600,
      id_token: 'h.' + Buffer.from(JSON.stringify({ email: 'g@gmail.test' })).toString('base64url') + '.s' },
    ...over,
  };
}
globalThis.fetch = async (url, init) => {
  world.fetchCalls.push({ url, init });
  return new Response(JSON.stringify(world.tokenResponse), { status: 200 });
};
const userClient = {
  auth: { getUser: async () => ({ data: { user: world.user } }) },
  rpc: async (name) => {
    assert.equal(name, 'current_account_id');
    return { data: world.account, error: world.accountError };
  },
};
const adminClientMock = {
  from: (table) => {
    assert.equal(table, 'google_tokens');
    const q = {
      select: () => q, eq: () => q,
      maybeSingle: async () => ({ data: world.existing, error: world.readError }),
      upsert: async (row, opts) => {
        world.upserts.push({ row, opts });
        // como Postgres: el NOT NULL se comprueba en el insert aunque la fila exista
        if (!row.account_id) return { error: { code: '23502', message: 'account_id not null' } };
        return { error: world.upsertError };
      },
    };
    return q;
  },
};
const mocks = {
  '@supabase/supabase-js': { createClient: () => adminClientMock },
  '@/lib/supabase/admin': { adminClient: () => adminClientMock },
  '@/lib/supabase/server': { createClient: async () => userClient },
  // el real (lee las GOOGLE_* de arriba); server-only solo vale dentro de Next
  '@/lib/env': load('src/lib/env.ts', { 'server-only': {} }),
};
const google = load('src/lib/google.ts', mocks);
mocks['@/lib/google'] = google;
const connect = load('src/app/api/google/connect/route.ts', mocks);
const callback = load('src/app/api/google/callback/route.ts', mocks);
const { NextRequest } = realRequire('next/server');

const HOST = 'coach.enuno.test';
function post(headers) {
  return new NextRequest(`https://${HOST}/api/google/connect`, {
    method: 'POST', headers: { host: HOST, ...headers },
  });
}
function back(query, cookie) {
  return new NextRequest(`https://${HOST}/api/google/callback?${query}`, {
    headers: { host: HOST, ...(cookie ? { cookie: `google_oauth_state=${cookie}` } : {}) },
  });
}
const loc = (res) => res.headers.get('location');
const deletesState = (res) => res.headers.getSetCookie()
  .some((c) => c.startsWith('google_oauth_state=;') && c.includes('Path=/api/google/callback') && c.includes('1970'));

// --- connect: solo POST del mismo origen --------------------------------------
reset();
let res = await connect.POST(post({ origin: `https://${HOST}`, 'sec-fetch-site': 'same-origin' }));
assert.equal(res.status, 303);
const authUrl = new URL(loc(res));
assert.equal(authUrl.host, 'accounts.google.com');
const state = authUrl.searchParams.get('state');
assert.ok(state && state.length >= 40 && state !== USER.id, 'state es un nonce, no el id de usuario');
const setCookie = res.headers.getSetCookie().find((c) => c.startsWith('google_oauth_state='));
for (const attr of ['HttpOnly', 'Secure', 'SameSite=lax', 'Path=/api/google/callback', 'Max-Age=600']) {
  assert.ok(setCookie.includes(attr), `cookie sin ${attr}: ${setCookie}`);
}
const cookieValue = setCookie.split(';')[0].slice('google_oauth_state='.length);
assert.ok(cookieValue.startsWith(`${state}.${USER.id}.`));

for (const headers of [
  { origin: 'https://evil.test' },
  { origin: `https://${HOST}.evil.test` },
  { origin: 'https://otro.enuno.test', 'sec-fetch-site': 'same-site' },
  { origin: 'null' },
  {}, // sin Origin
  { origin: `https://${HOST}`, 'sec-fetch-site': 'cross-site' },
]) {
  res = await connect.POST(post(headers));
  assert.equal(res.status, 403, JSON.stringify(headers));
  assert.equal(res.headers.getSetCookie().length, 0);
}
// detrás de un proxy que reescribe host
res = await connect.POST(new NextRequest('https://interno/api/google/connect', {
  method: 'POST', headers: { host: 'interno', 'x-forwarded-host': HOST, origin: `https://${HOST}` },
}));
assert.equal(res.status, 303);

res = connect.GET(new NextRequest(`https://${HOST}/api/google/connect`));
assert.equal(res.status, 303);
assert.equal(loc(res), `https://${HOST}/ajustes`);
assert.equal(res.headers.getSetCookie().length, 0, 'un GET no arranca OAuth');

reset({ user: null });
res = await connect.POST(post({ origin: `https://${HOST}` }));
assert.equal(loc(res), `https://${HOST}/login`);

// --- callback: state antes que nada -------------------------------------------
const fresh = google.newOAuthState(USER.id);
const rejected = [
  ['sin cookie', `code=c&state=${fresh.state}`, undefined],
  ['sin state', 'code=c', fresh.cookie],
  ['state ajeno', `code=c&state=${google.newOAuthState(USER.id).state}`, fresh.cookie],
  ['cookie de otro usuario', `code=c&state=${fresh.state}`, google.newOAuthState('33333333-3333-4333-8333-333333333333').cookie.replace(/^[^.]+/, fresh.state)],
  ['cookie caducada', `code=c&state=${fresh.state}`, `${fresh.state}.${USER.id}.${Date.now() - 11 * 60_000}`],
  ['cookie con basura', `code=c&state=${fresh.state}`, `${fresh.state}.${USER.id}.x.y`],
  ['Google devuelve error', `error=access_denied&state=${fresh.state}`, fresh.cookie],
];
for (const [name, query, cookie] of rejected) {
  reset();
  res = await callback.GET(back(query, cookie));
  assert.equal(loc(res), 'https://app.enuno.test/ajustes?google=error', name);
  assert.equal(world.fetchCalls.length, 0, `${name}: no se canjea el código`);
  assert.equal(world.upserts.length, 0, name);
  assert.ok(deletesState(res), `${name}: la cookie se borra`);
}

reset({ user: null });
res = await callback.GET(back(`code=c&state=${fresh.state}`, fresh.cookie));
assert.equal(loc(res), 'https://app.enuno.test/login');
assert.equal(world.fetchCalls.length, 0);

reset({ account: null });
res = await callback.GET(back(`code=c&state=${fresh.state}`, fresh.cookie));
assert.equal(loc(res), 'https://app.enuno.test/ajustes?google=error');
assert.equal(world.fetchCalls.length, 0, 'sin negocio no se canjea');

// --- callback: persistencia ---------------------------------------------------
reset();
res = await callback.GET(back(`code=c&state=${fresh.state}`, fresh.cookie));
assert.equal(loc(res), 'https://app.enuno.test/ajustes?google=ok');
assert.equal(world.fetchCalls.length, 1);
assert.equal(world.upserts.length, 1);
assert.deepEqual(world.upserts[0].opts, { onConflict: 'user_id' });
assert.equal(world.upserts[0].row.account_id, ACCOUNT);
assert.equal(world.upserts[0].row.user_id, USER.id);
assert.equal(world.upserts[0].row.email, 'g@gmail.test');
assert.equal(world.upserts[0].row.refresh_token, 'rt');
assert.ok(deletesState(res));

// reconexión: Google no repite refresh_token y se conserva el anterior
reset({ existing: { refresh_token: 'rt-viejo' } });
world.tokenResponse = { ...world.tokenResponse, refresh_token: undefined };
res = await callback.GET(back(`code=c&state=${fresh.state}`, fresh.cookie));
assert.equal(loc(res), 'https://app.enuno.test/ajustes?google=ok');
assert.equal(world.upserts[0].row.refresh_token, 'rt-viejo');

// ni nuevo ni previo (filas antiguas guardaban ""): error, no una conexión que muere en 1 h
reset({ existing: { refresh_token: '' } });
world.tokenResponse = { ...world.tokenResponse, refresh_token: undefined };
res = await callback.GET(back(`code=c&state=${fresh.state}`, fresh.cookie));
assert.equal(loc(res), 'https://app.enuno.test/ajustes?google=error');
assert.equal(world.upserts.length, 0);

// los errores de escritura y lectura ya no acaban en google=ok
for (const over of [{ upsertError: { message: 'boom' } }, { readError: { message: 'boom' } }]) {
  reset(over);
  res = await callback.GET(back(`code=c&state=${fresh.state}`, fresh.cookie));
  assert.equal(loc(res), 'https://app.enuno.test/ajustes?google=error', JSON.stringify(over));
}

// el canje falla en Google
reset();
globalThis.fetch = async () => new Response('invalid_grant', { status: 400 });
res = await callback.GET(back(`code=c&state=${fresh.state}`, fresh.cookie));
assert.equal(loc(res), 'https://app.enuno.test/ajustes?google=error');

console.log('ok: oauth state, persistencia de google_tokens y validación de /auth/confirm');
