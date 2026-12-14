// Sin red, sin base de datos ni dependencias adicionales: node scripts/test-schema-expected.mjs
//
// 1. SCHEMA_EXPECTED (src/lib/schema-expected.ts) tiene que ser la versión del ÚLTIMO
//    fichero de supabase/migrations/. Si añades una migración y no lo subes, esto falla:
//    /api/health daría por buena una base a la que le falta tu migración.
// 2. /api/health (con Supabase simulado): 200/503 según la versión de la base, y el
//    detalle solo con el CRON_SECRET (auditoría A4, docs/MIGRACIONES.md).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Module, { createRequire } from 'node:module';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const realRequire = createRequire(import.meta.url);

// --- Carga de los .ts transpilados, con mocks ------------------------------------------
let rpcResult = () => Promise.resolve({ data: null, error: null });
const rpcCalls = [];
const admin = {
  rpc(name, args) {
    rpcCalls.push(name);
    // la ruta encadena .abortSignal(): el resultado se resuelve ahí
    return { abortSignal: () => rpcResult(name, args) };
  },
};
let adminThrows = null;
const mocks = {
  '@/lib/supabase/admin': {
    adminClient: () => {
      if (adminThrows) throw adminThrows;
      return admin;
    },
  },
  'next/server': {
    NextResponse: {
      json: (body, init) => ({ status: init?.status ?? 200, body, headers: init?.headers ?? {} }),
    },
  },
};

const cache = new Map();
function load(file) {
  const abs = path.resolve(root, file);
  if (cache.has(abs)) return cache.get(abs).exports;
  const out = ts.transpileModule(fs.readFileSync(abs, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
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

// --- 1. SCHEMA_EXPECTED = último fichero de supabase/migrations/ ------------------------
const dir = path.join(root, 'supabase', 'migrations');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
assert.ok(files.length > 0, 'no hay migraciones en supabase/migrations/');

// El CLI toma como versión el prefijo numérico y lo ordena; dos ficheros con la misma
// versión o un nombre sin prefijo hacen fallar `supabase db push`.
for (const f of files) {
  assert.match(f, /^\d{14}_[\w-]+\.sql$/, `nombre de migración no válido: ${f} (formato AAAAMMDDhhmmss_nombre.sql)`);
}
const versions = files.map((f) => f.slice(0, 14));
const dup = versions.find((v, i) => versions.indexOf(v) !== i);
assert.equal(dup, undefined, `dos migraciones con la misma versión ${dup}`);

const last = files[files.length - 1];
const lastVersion = last.slice(0, 14);
const { SCHEMA_EXPECTED, schemaState, schemaOk } = load('src/lib/schema-expected.ts');
assert.equal(
  SCHEMA_EXPECTED,
  lastVersion,
  `src/lib/schema-expected.ts dice SCHEMA_EXPECTED = "${SCHEMA_EXPECTED}", pero la última ` +
    `migración es ${last}. Pon "${lastVersion}" (ver docs/MIGRACIONES.md).`
);

// --- schemaState -----------------------------------------------------------------------
assert.equal(schemaState('20261214000200', '20261214000200'), 'al_dia');
assert.equal(schemaState('20261214000300', '20261214000200'), 'por_delante');
assert.equal(schemaState('20261213175505', '20261214000200'), 'por_detras');
// como número, no como texto
assert.equal(schemaState('9', '10'), 'por_detras');
assert.equal(schemaState('10', '9'), 'por_delante');
for (const raro of [null, undefined, '', 'abc', '2026-12-14', ' 20261214000200']) {
  assert.equal(schemaState(raro, '20261214000200'), 'desconocida', String(raro));
}
assert.equal(schemaOk('al_dia'), true);
assert.equal(schemaOk('por_delante'), true);
assert.equal(schemaOk('por_detras'), false);
assert.equal(schemaOk('desconocida'), false);

// --- 2. /api/health ------------------------------------------------------------------
process.env.CRON_SECRET = 's3creto';
const { GET } = load('src/app/api/health/route.ts');

function req(authorization) {
  const h = authorization ? { authorization } : {};
  return { headers: { get: (k) => h[k.toLowerCase()] ?? null } };
}
const AUTH = 'Bearer s3creto';
function db(version) {
  rpcResult = () => Promise.resolve({ data: version, error: null });
}

// al día: 200 y, sin secreto, nada más que { ok }
db(SCHEMA_EXPECTED);
let res = await GET(req());
assert.equal(res.status, 200);
assert.deepEqual(res.body, { ok: true });
assert.equal(res.headers['Cache-Control'], 'no-store');
assert.deepEqual(rpcCalls, ['schema_version']);

// con el secreto, el detalle
res = await GET(req(AUTH));
assert.equal(res.status, 200);
assert.deepEqual(res.body, {
  ok: true, state: 'al_dia', expected: SCHEMA_EXPECTED, actual: SCHEMA_EXPECTED, error: null,
});

// un secreto equivocado no enseña nada
res = await GET(req('Bearer otro'));
assert.deepEqual(res.body, { ok: true });

// por delante: bien (migración aplicada antes de desplegar la web que la usa)
db('99991231235959');
res = await GET(req(AUTH));
assert.equal(res.status, 200);
assert.equal(res.body.state, 'por_delante');

// por detrás: 503
db('20000101000000');
res = await GET(req());
assert.equal(res.status, 503);
assert.deepEqual(res.body, { ok: false });
res = await GET(req(AUTH));
assert.equal(res.status, 503);
assert.equal(res.body.state, 'por_detras');
assert.equal(res.body.actual, '20000101000000');

// sin historial (schema_version() null): 503, no se sabe
db(null);
res = await GET(req(AUTH));
assert.equal(res.status, 503);
assert.equal(res.body.state, 'desconocida');

// la RPC falla: 503, y el mensaje solo con el secreto
rpcResult = () => Promise.resolve({ data: null, error: { message: 'permission denied for function schema_version' } });
res = await GET(req());
assert.equal(res.status, 503);
assert.deepEqual(res.body, { ok: false });
res = await GET(req(AUTH));
assert.equal(res.body.state, 'sin_respuesta');
assert.equal(res.body.error, 'permission denied for function schema_version');

// la base no contesta (timeout, red): 503
rpcResult = () => Promise.reject(new Error('This operation was aborted'));
res = await GET(req(AUTH));
assert.equal(res.status, 503);
assert.equal(res.body.state, 'sin_respuesta');
assert.equal(res.body.error, 'This operation was aborted');

// sin service role key: createClient lanza; también 503
adminThrows = new Error('supabaseKey is required.');
res = await GET(req());
assert.equal(res.status, 503);
assert.deepEqual(res.body, { ok: false });
adminThrows = null;

// sin CRON_SECRET configurado nadie ve el detalle, ni con "Bearer undefined"
delete process.env.CRON_SECRET;
db(SCHEMA_EXPECTED);
res = await GET(req('Bearer undefined'));
assert.deepEqual(res.body, { ok: true });

console.log(`OK: SCHEMA_EXPECTED = ${SCHEMA_EXPECTED} (${last}) y /api/health responde como debe`);
