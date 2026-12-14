// Sin red ni base de datos: node scripts/test-calendly-webhook.mjs
//
// El webhook de Calendly por negocio solo acepta la signing_key de ESE negocio. El
// secreto de plataforma (CALENDLY_WEBHOOK_SECRET) ya no sirve de comodín: con él, quien
// lo tuviera firmaba eventos para cualquier negocio sin clave propia (P3 de la auditoría
// de diciembre de 2026).
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Module, { createRequire } from 'node:module';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const realRequire = createRequire(import.meta.url);

const db = { calls: [], settings: null };
function query(table) {
  const q = { table, op: 'select', filters: {} };
  const run = () => {
    db.calls.push(q);
    if (table === 'calendly_settings') return Promise.resolve({ data: db.settings, error: null });
    if (table === 'appointments') return Promise.resolve({ data: [], error: null });
    throw new Error(`consulta inesperada: ${table}`);
  };
  const b = {
    select() { return b; },
    insert(p) { q.op = 'insert'; q.payload = p; return b; },
    update(p) { q.op = 'update'; q.payload = p; return b; },
    eq(k, v) { q.filters[k] = v; return b; },
    maybeSingle: run,
    single: run,
    then(res, rej) { return run().then(res, rej); },
  };
  return b;
}
const mocks = {
  '@/lib/supabase/admin': { adminClient: () => ({ from: query, rpc: () => { throw new Error('rpc inesperada'); } }) },
  '@/lib/crm': { fmtDate: () => 'lunes', fmtTime: () => '10:00' },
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
    return realRequire(spec);
  };
  mod._compile(out, abs);
  return mod.exports;
}

const { POST } = load('src/app/api/calendly/webhook/[account]/route.ts');
const ACCOUNT = 'aaaaaaaa-0000-4000-8000-000000000001';
process.env.CALENDLY_WEBHOOK_SECRET = 'secreto-de-plataforma';

const payload = JSON.stringify({
  event: 'invitee.canceled',
  payload: { email: 'lead@test', scheduled_event: { start_time: '2026-12-20T10:00:00Z' } },
});
function deliver(secret, account = ACCOUNT) {
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex');
  const headers = { 'calendly-webhook-signature': `t=${t},v1=${v1}` };
  db.calls = [];
  return POST(
    { text: async () => payload, headers: { get: (k) => headers[k.toLowerCase()] ?? null } },
    { params: Promise.resolve({ account }) }
  );
}

// 1. Negocio sin signing_key: 400 aunque la firma cuadre con el secreto de plataforma
db.settings = null;
let r = await deliver('secreto-de-plataforma');
assert.deepEqual(r, { status: 400, body: { error: 'signature' } });
assert.deepEqual(db.calls.map((q) => q.table), ['calendly_settings'], 'no se toca nada más');

// fila sin clave (vacía): igual
db.settings = { signing_key: '' };
assert.equal((await deliver('secreto-de-plataforma')).status, 400);
db.settings = { signing_key: null };
assert.equal((await deliver('secreto-de-plataforma')).status, 400);

// 2. Negocio con clave: el secreto de plataforma ya no la sustituye
db.settings = { signing_key: 'clave-del-negocio' };
r = await deliver('secreto-de-plataforma');
assert.equal(r.status, 400);
assert.deepEqual(db.calls.map((q) => q.table), ['calendly_settings']);

// 3. Firmado con la clave del negocio: entra y todo se filtra por ese negocio
r = await deliver('clave-del-negocio');
assert.deepEqual(r, { status: 200, body: { received: true } });
assert.equal(db.calls.find((q) => q.table === 'appointments').filters.account_id, ACCOUNT);

// 4. Un account que no es UUID ni llega a la base
assert.equal((await deliver('clave-del-negocio', 'no-es-uuid')).status, 404);
assert.equal(db.calls.length, 0);

console.log('OK: el webhook de Calendly solo acepta la clave del negocio; sin clave, 400.');
