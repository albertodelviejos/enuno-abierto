// Sin red, sin base de datos ni dependencias adicionales: node scripts/test-authz.mjs
//
// A11: requireStaff(), requireClient() y requireStaffApi() (src/lib/auth.ts) con Supabase
// simulado, y qué páginas del panel exigen qué rol (para que una guarda no se caiga sin
// que nadie lo note).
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

// --- Mocks ------------------------------------------------------------------------------
class Redirect extends Error { constructor(to) { super(`redirect ${to}`); this.to = to; } }
class NotFound extends Error { constructor() { super('notFound'); } }
const navigation = {
  redirect: (to) => { throw new Redirect(to); },
  notFound: () => { throw new NotFound(); },
};

const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'ana@coach.test' };
const ACCOUNT = '22222222-2222-4222-8222-222222222222';
let world;
function reset(over = {}) {
  world = {
    user: USER, profile: { id: USER.id, role: 'coach', full_name: 'Ana', account_id: ACCOUNT },
    profileError: null, clientId: null, role: 'coach', account: ACCOUNT, rpcError: null,
    calls: { getUser: 0 },
    ...over,
  };
}
const supabase = {
  auth: {
    async getUser() {
      world.calls.getUser++;
      return { data: { user: world.user }, error: null };
    },
  },
  from(table) {
    assert.equal(table, 'profiles');
    const q = {
      select: () => q,
      eq: (col, val) => { assert.equal(col, 'id'); assert.equal(val, USER.id); return q; },
      maybeSingle: async () => ({ data: world.profileError ? null : world.profile, error: world.profileError }),
    };
    return q;
  },
  async rpc(name) {
    if (world.rpcError) return { data: null, error: world.rpcError };
    if (name === 'my_client_id') return { data: world.clientId, error: null };
    if (name === 'my_role') return { data: world.role, error: null };
    if (name === 'current_account_id') return { data: world.account, error: null };
    throw new Error(`rpc inesperada ${name}`);
  },
};

const auth = load('src/lib/auth.ts', {
  'server-only': {},
  // fuera de un render de React, cache() no deduplica: aquí da igual
  react: { cache: (fn) => fn },
  'next/navigation': navigation,
  '@/lib/supabase/server': { createClient: async () => supabase },
});
const { getMe, requireStaff, requireClient, requireStaffApi } = auth;

async function outcome(promise) {
  try {
    return { value: await promise };
  } catch (e) {
    if (e instanceof Redirect) return { redirect: e.to };
    if (e instanceof NotFound) return { notFound: true };
    throw e;
  }
}

// --- getMe -----------------------------------------------------------------------------
reset();
assert.deepEqual(await getMe(), { user: USER, profile: world.profile, role: 'coach' });
reset({ user: null });
assert.equal(await getMe(), null);
reset({ profile: null });
assert.deepEqual(await getMe(), { user: USER, profile: null, role: null });
// un fallo de la base no es «sin perfil»
reset({ profileError: { message: 'caída', code: '500' } });
await assert.rejects(getMe(), /getMe profiles: caída/);

// --- requireStaff (páginas del panel) ----------------------------------------------------
reset({ user: null });
assert.deepEqual(await outcome(requireStaff()), { redirect: '/login' });

reset();
assert.deepEqual((await outcome(requireStaff())).value, { user: USER, profile: world.profile, role: 'coach' });
assert.deepEqual(await outcome(requireStaff(['admin'])), { redirect: '/panel' }, 'coach en página de admin');
assert.deepEqual(await outcome(requireStaff(['admin', 'comercial'])), { redirect: '/panel' });
assert.equal((await outcome(requireStaff(['admin', 'coach']))).value.role, 'coach');

reset({ profile: { ...world.profile, role: 'admin' } });
assert.equal((await outcome(requireStaff(['admin']))).value.role, 'admin');

// Sin perfil en el negocio activo: como el layout. Cliente → /app; si no, 404 (nunca
// /panel, que vuelve a pasar por aquí)
reset({ profile: null, clientId: '33333333-3333-4333-8333-333333333333' });
assert.deepEqual(await outcome(requireStaff()), { redirect: '/app' });
reset({ profile: null, clientId: null });
assert.deepEqual(await outcome(requireStaff()), { notFound: true });
assert.deepEqual(await outcome(requireStaff(['admin'])), { notFound: true });

// --- requireClient (app de cliente) ----------------------------------------------------
reset({ user: null });
assert.deepEqual(await outcome(requireClient()), { redirect: '/app/login' });
reset({ clientId: null });
assert.deepEqual(await outcome(requireClient()), { redirect: '/app' });
reset({ clientId: '33333333-3333-4333-8333-333333333333' });
assert.deepEqual((await outcome(requireClient())).value, { user: USER, clientId: '33333333-3333-4333-8333-333333333333' });

// --- requireStaffApi (route handlers) ----------------------------------------------------
async function api(roles) {
  const r = await requireStaffApi(roles);
  if (r.ok) return { ok: true, role: r.role, accountId: r.accountId, user: r.user };
  return { status: r.response.status, body: await r.response.json() };
}
reset({ user: null });
assert.deepEqual(await api(['admin']), { status: 401, body: { error: 'auth' } });
reset({ rpcError: { message: 'caída' } });
assert.deepEqual(await api(['admin']), { status: 500, body: { error: 'db' } });
reset({ role: null });
assert.deepEqual(await api(), { status: 403, body: { error: 'forbidden' } }, 'sin rol (cliente) ni sin lista');
reset({ role: 'coach' });
assert.deepEqual(await api(['admin', 'comercial']), { status: 403, body: { error: 'forbidden' } });
reset({ role: 'admin', account: null });
assert.deepEqual(await api(['admin']), { status: 401, body: { error: 'auth' } });
reset({ role: 'comercial' });
assert.deepEqual(await api(['admin', 'comercial']), { ok: true, role: 'comercial', accountId: ACCOUNT, user: USER });
reset({ role: 'coach' });
assert.equal((await api()).ok, true, 'sin lista: cualquier rol del equipo');

// --- Qué exige cada página ---------------------------------------------------------------
// Si cambia, que sea a propósito. Las demás páginas del panel no piden rol (ver informe de
// la fase 4: las dudosas se dejaron sin guarda).
const PAGE_ROLES = {
  'equipo/page.tsx': '["admin"]',
  'finanzas/page.tsx': '["admin"]',
  'landings/page.tsx': '["admin"]',
  'programas/nuevo/page.tsx': '["admin"]',
  'cuadro-mandos/page.tsx': '["admin", "comercial"]',
  'leads/page.tsx': '["admin", "comercial"]',
  'leads/[id]/page.tsx': '["admin", "comercial"]',
  'leads/nuevo/layout.tsx': '["admin", "comercial"]',
  'llamadas/page.tsx': '["admin", "comercial"]',
  'clientes/nuevo/layout.tsx': '["admin", "comercial"]',
};
const panel = path.join(root, 'src/app/(app)');
for (const [file, roles] of Object.entries(PAGE_ROLES)) {
  const src = fs.readFileSync(path.join(panel, file), 'utf8');
  assert.ok(src.includes(`requireStaff(${roles})`), `${file} exige ${roles}`);
}

console.log('test-authz: ok');
