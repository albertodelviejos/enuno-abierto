// Sin red, sin base de datos ni dependencias adicionales: node scripts/test-proxy.mjs
//
// src/proxy.ts con el cliente de Supabase simulado:
// - A13: en una ruta pública no se pregunta a Auth (ni getClaims ni getUser); solo se
//   renueva la cookie si el token caducó. En las protegidas, getClaims().
// - Las redirecciones de siempre: sin sesión al login que toca, con sesión fuera del login.
// - CSRF (P3): un POST/PUT/PATCH/DELETE a /api/* con Origin de otro host da 403 antes de
//   tocar nada; sin Origin pasa; los webhooks y crons quedan fuera.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const realRequire = createRequire(import.meta.url);

function load(rel, mocks = {}) {
  const abs = path.resolve(root, rel);
  const out = ts.transpileModule(fs.readFileSync(abs, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = new Module(abs);
  mod.require = (spec) => {
    if (spec in mocks) return mocks[spec];
    if (spec.startsWith('@/')) return load(path.join('src', spec.slice(2)) + '.ts', mocks);
    if (spec.startsWith('.')) return load(path.join(path.dirname(path.relative(root, abs)), spec) + '.ts', mocks);
    return realRequire(spec);
  };
  mod._compile(out, abs);
  return mod.exports;
}

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://proyecto.supabase.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon';

// --- Supabase simulado ---------------------------------------------------------------
let world;
function reset(over = {}) {
  world = { signedIn: false, expired: false, clients: 0, calls: [], ...over };
}
const ssr = {
  createServerClient(url, key, { cookies }) {
    assert.equal(url, 'https://proyecto.supabase.test');
    assert.equal(key, 'anon');
    world.clients++;
    return {
      auth: {
        async getSession() {
          world.calls.push('getSession');
          // token caducado: supabase-js lo renueva y guarda las cookies nuevas
          if (world.expired) cookies.setAll([{ name: 'sb-proyecto-auth-token', value: 'renovado', options: { path: '/' } }]);
          return { data: { session: world.signedIn ? { access_token: 'jwt' } : null }, error: null };
        },
        async getClaims() {
          world.calls.push('getClaims');
          if (world.expired) cookies.setAll([{ name: 'sb-proyecto-auth-token', value: 'renovado', options: { path: '/' } }]);
          return world.signedIn
            ? { data: { claims: { sub: '11111111-1111-4111-8111-111111111111' } }, error: null }
            : { data: null, error: null };
        },
        async getUser() {
          world.calls.push('getUser');
          throw new Error('el proxy no debe llamar a getUser');
        },
      },
    };
  },
};

const { proxy } = load('src/proxy.ts', { '@supabase/ssr': ssr });
const { NextRequest } = realRequire('next/server');

const HOST = 'coach.enuno.test';
function req(pathname, { method = 'GET', headers = {} } = {}) {
  return new NextRequest(`https://${HOST}${pathname}`, { method, headers: { host: HOST, ...headers } });
}
const location = (res) => {
  const loc = res.headers.get('location');
  return loc ? new URL(loc).pathname : null;
};
const passes = (res) => res.headers.get('x-middleware-next') === '1';
const authCalls = () => world.calls.filter((c) => c === 'getClaims' || c === 'getUser');

// --- Rutas públicas: sin Auth --------------------------------------------------------
const PUBLIC = [
  '/', '/sw.js', '/api/health', '/privacidad', '/terminos', '/borrar-datos',
  '/agenda', '/agenda/confirmacion/abc', '/api/agenda/book', '/pago/abc',
  '/api/stripe/webhook', '/api/stripe/webhook/acc', '/api/calendly/webhook/acc',
  '/api/cron/riesgo', '/onboarding/tok', '/api/onboarding/submit', '/f/abc',
  '/api/formularios/submit', '/auth/callback', '/auth/confirm',
];
for (const p of PUBLIC) {
  for (const signedIn of [false, true]) {
    reset({ signedIn });
    const res = await proxy(req(p));
    assert.ok(passes(res), `${p} pasa`);
    assert.deepEqual(authCalls(), [], `${p}: sin Auth`);
    assert.deepEqual(world.calls, ['getSession'], `${p}: solo lee la cookie`);
  }
}

// Con el token caducado, la ruta pública devuelve la cookie renovada (un Server
// Component no podría guardarla)
reset({ signedIn: true, expired: true });
let res = await proxy(req('/agenda'));
assert.ok(passes(res));
assert.ok(res.headers.getSetCookie().some((c) => c.startsWith('sb-proyecto-auth-token=renovado')));
assert.deepEqual(authCalls(), []);

// Parecidas a una pública, pero no lo son
for (const p of ['/api/healthz', '/fx', '/panel', '/api/equipo/crear', '/app']) {
  reset();
  res = await proxy(req(p));
  assert.deepEqual(authCalls(), ['getClaims'], `${p}: protegida`);
}

// --- Rutas protegidas: getClaims y redirecciones ---------------------------------------
reset();
res = await proxy(req('/panel'));
assert.equal(location(res), '/login');
assert.deepEqual(world.calls, ['getClaims']);

reset();
assert.equal(location(await proxy(req('/clientes/abc/pagos'))), '/login');
reset();
assert.equal(location(await proxy(req('/app/progreso'))), '/app/login', 'cliente: su login');
reset();
assert.equal(location(await proxy(req('/app'))), '/app/login');

reset({ signedIn: true });
res = await proxy(req('/panel'));
assert.ok(passes(res));
assert.deepEqual(world.calls, ['getClaims']);

// Con el token caducado, la protegida también devuelve la cookie renovada
reset({ signedIn: true, expired: true });
res = await proxy(req('/clientes'));
assert.ok(passes(res));
assert.ok(res.headers.getSetCookie().some((c) => c.startsWith('sb-proyecto-auth-token=renovado')));

// Logins: sin sesión se sirven; con sesión, al panel o a la app
reset();
assert.ok(passes(await proxy(req('/login'))));
reset();
assert.ok(passes(await proxy(req('/app/login'))));
reset({ signedIn: true });
assert.equal(location(await proxy(req('/login'))), '/panel');
reset({ signedIn: true });
assert.equal(location(await proxy(req('/app/login'))), '/app');

// /mi (PWA antigua): al login de cliente sin tocar Supabase
reset({ signedIn: true });
assert.equal(location(await proxy(req('/mi/progreso'))), '/app/login');
assert.equal(world.clients, 0);

console.log('test-proxy: ok');

// --- CSRF: Origin en las escrituras a /api/* -------------------------------------------
const { isCrossSiteApiWrite, ORIGIN_EXEMPT } = load('src/lib/proxy-rules.ts');
const H = (h) => new Headers({ host: HOST, ...h });

async function blocked(pathname, method, headers) {
  reset({ signedIn: true });
  const r = await proxy(req(pathname, { method, headers }));
  if (r.status !== 403) return false;
  assert.deepEqual(await r.json(), { error: 'origin' });
  assert.equal(world.clients, 0, 'el 403 sale antes de crear el cliente de Supabase');
  return true;
}

const EVIL = { origin: 'https://evil.test' };
// Un subdominio hermano también es otro host: es justo lo que SameSite no para
const SIBLING = { origin: 'https://otro-coach.enuno.test' };
for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
  for (const p of ['/api/equipo/crear', '/api/stripe/payment-link', '/api/agenda/book', '/api/ia']) {
    assert.ok(await blocked(p, method, EVIL), `${method} ${p} desde otra web`);
    assert.ok(await blocked(p, method, SIBLING), `${method} ${p} desde otro negocio`);
  }
}
assert.ok(await blocked('/api/equipo/crear', 'POST', { origin: 'null' }), 'Origin null');
assert.ok(await blocked('/api/equipo/crear', 'POST', { origin: 'https://coach.enuno.test:8443' }), 'otro puerto');
assert.ok(await blocked('/api/equipo/crear', 'POST', { origin: 'http://coach.enuno.test.evil.test' }), 'sufijo');
assert.ok(await blocked('/api/equipo/crear', 'POST', { origin: 'chrome-extension://abc' }), 'otro esquema');

// Mismo host: pasa (y sigue al control de sesión)
for (const origin of ['https://coach.enuno.test', 'https://COACH.enuno.test', 'https://coach.enuno.test:443', 'http://coach.enuno.test']) {
  reset({ signedIn: true });
  const r = await proxy(req('/api/equipo/crear', { method: 'POST', headers: { origin } }));
  assert.ok(passes(r), origin);
}
// x-forwarded-host vale igual que Host (criterio de las Server Actions)
assert.equal(isCrossSiteApiWrite('POST', '/api/x', new Headers({ host: 'interno:3000', 'x-forwarded-host': 'coach.enuno.test', origin: 'https://coach.enuno.test' })), false);
assert.equal(isCrossSiteApiWrite('POST', '/api/x', new Headers({ host: 'interno:3000', origin: 'https://coach.enuno.test' })), true);
// Host con mayúsculas o puerto por defecto
assert.equal(isCrossSiteApiWrite('POST', '/api/x', new Headers({ host: 'Coach.Enuno.Test:443', origin: 'https://coach.enuno.test' })), false);
// Dominio propio de un negocio: su Host es el suyo
assert.equal(isCrossSiteApiWrite('POST', '/api/x', new Headers({ host: 'www.coach-propio.es', origin: 'https://www.coach-propio.es' })), false);
assert.equal(isCrossSiteApiWrite('POST', '/api/x', new Headers({ host: 'www.coach-propio.es', origin: 'https://coach-propio.es' })), true);

// Sin Origin: no es un navegador, pasa
reset({ signedIn: true });
assert.ok(passes(await proxy(req('/api/equipo/crear', { method: 'POST' }))));

// GET/HEAD/OPTIONS no se miran
for (const method of ['GET', 'HEAD', 'OPTIONS']) {
  assert.equal(isCrossSiteApiWrite(method, '/api/nutricion/off', H(EVIL)), false, method);
}
// Fuera de /api no se mira (las Server Actions tienen su propia comprobación en Next)
assert.equal(isCrossSiteApiWrite('POST', '/panel', H(EVIL)), false);
assert.equal(isCrossSiteApiWrite('POST', '/apix', H(EVIL)), false);
assert.equal(isCrossSiteApiWrite('POST', '/api', H(EVIL)), true);

// Terceros desde sus servidores: webhooks de Stripe y Calendly, y crons
assert.deepEqual(ORIGIN_EXEMPT, ['/api/stripe/webhook', '/api/calendly/webhook', '/api/cron']);
for (const p of ['/api/stripe/webhook', '/api/stripe/webhook/acc', '/api/calendly/webhook', '/api/calendly/webhook/acc', '/api/cron/riesgo']) {
  assert.equal(await blocked(p, 'POST', EVIL), false, `${p} exento`);
}
// …pero solo esas rutas: un prefijo parecido no cuela
assert.equal(isCrossSiteApiWrite('POST', '/api/stripe/webhooks-falso', H(EVIL)), true);
assert.equal(isCrossSiteApiWrite('POST', '/api/stripe/connect', H(EVIL)), true);
assert.equal(isCrossSiteApiWrite('POST', '/api/cronx', H(EVIL)), true);

console.log('test-proxy: csrf ok');
