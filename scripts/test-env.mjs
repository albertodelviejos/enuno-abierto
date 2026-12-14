// Sin red, sin base de datos ni dependencias adicionales: node scripts/test-env.mjs
//
// A17: el catálogo de variables de entorno (src/lib/env.ts), .env.example y las lecturas
// de process.env del código tienen que decir lo mismo; .env.example no lleva valores; y
// register() avisa de cada obligatoria que falte con una línea JSON, sin lanzar nunca.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const realRequire = createRequire(import.meta.url);

// Transpila un .ts del repo; los imports relativos y '@/…' se cargan igual, salvo los mocks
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

const SERVER_ONLY = { 'server-only': {} };
const env = load('src/lib/env.ts', SERVER_ONLY);
const { ENV_VARS, missingRequiredEnv, reportMissingEnv, publicEnv, serverEnv, MissingEnvError } = env;
const names = ENV_VARS.map((v) => v.name);

// --- El catálogo -------------------------------------------------------------------
assert.equal(new Set(names).size, names.length, 'sin nombres repetidos');
for (const v of ENV_VARS) {
  assert.match(v.name, /^[A-Z][A-Z0-9_]+$/, v.name);
  assert.equal(typeof v.required, 'boolean', v.name);
  assert.ok(v.purpose.trim(), `${v.name}: para qué sirve`);
  assert.ok(v.breaks.trim(), `${v.name}: qué se rompe si falta`);
}

// --- Las lecturas de process.env del código están todas en el catálogo -----------------
// Las que pone la plataforma (Next, Node) no se configuran: fuera.
const PLATFORM = new Set(['NEXT_RUNTIME', 'NODE_ENV', 'TZ']);
function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(p);
    else if (/\.(ts|tsx)$/.test(entry.name)) yield p;
  }
}
const used = new Map();
for (const file of walk(path.join(root, 'src'))) {
  // los comentarios no leen nada (y algunos citan process.env para explicarlo)
  const src = fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join('\n');
  const rel = path.relative(root, file);
  // Un acceso dinámico no se puede comprobar, y una NEXT_PUBLIC_* leída así no se
  // incrusta en el bundle del navegador.
  assert.ok(!/process\.env\[/.test(src), `${rel}: process.env[…] dinámico`);
  for (const [, name] of src.matchAll(/process\.env\.([A-Z][A-Z0-9_]+)/g)) {
    if (!PLATFORM.has(name)) used.set(name, rel);
  }
}
for (const [name, file] of used) {
  assert.ok(names.includes(name), `${name} (en ${file}) no está en src/lib/env.ts`);
}
for (const name of names) {
  assert.ok(used.has(name), `${name} está en el catálogo pero el código no la lee`);
}

// Las NEXT_PUBLIC_* se leen con su nombre literal en env-public.ts (si no, no se incrustan)
const publicSrc = fs.readFileSync(path.join(root, 'src/lib/env-public.ts'), 'utf8');
for (const name of names.filter((n) => n.startsWith('NEXT_PUBLIC_'))) {
  assert.ok(publicSrc.includes(`process.env.${name}`), `${name} literal en env-public.ts`);
}

// --- .env.example: los mismos nombres y ningún valor ---------------------------------
const example = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
const exampleNames = [];
for (const [i, raw] of example.split('\n').entries()) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  const m = /^([A-Z][A-Z0-9_]*)=$/.exec(line);
  assert.ok(m, `.env.example:${i + 1} tiene que ser NOMBRE= sin valor: «${line.slice(0, 40)}»`);
  exampleNames.push(m[1]);
}
assert.deepEqual([...exampleNames].sort(), [...names].sort(), '.env.example = catálogo');

// --- Validación -----------------------------------------------------------------------
const required = ENV_VARS.filter((v) => v.required).map((v) => v.name);
assert.ok(required.includes('NEXT_PUBLIC_SUPABASE_URL'));
assert.ok(required.includes('SUPABASE_SERVICE_ROLE_KEY'));
assert.ok(!required.includes('ANTHROPIC_API_KEY'), 'la IA es opcional');

const full = Object.fromEntries(names.map((n) => [n, 'x']));
assert.deepEqual(missingRequiredEnv(full), []);
assert.deepEqual(missingRequiredEnv({}).map((v) => v.name), required);
// "" cuenta como ausente (variable creada en Vercel sin valor); las opcionales no avisan
const partial = { ...full, CRON_SECRET: '', ANTHROPIC_API_KEY: undefined };
assert.deepEqual(missingRequiredEnv(partial).map((v) => v.name), ['CRON_SECRET']);

const lines = [];
const reported = reportMissingEnv(partial, (l) => lines.push(l));
assert.deepEqual(reported, ['CRON_SECRET']);
assert.equal(lines.length, 1);
assert.ok(!lines[0].includes('\n'), 'una sola línea');
const entry = JSON.parse(lines[0]);
assert.equal(entry.level, 'error');
assert.equal(entry.msg, 'env_missing');
assert.equal(entry.variable, 'CRON_SECRET');
assert.ok(entry.breaks.includes('crons'));
assert.equal(entry.value, undefined, 'nunca un valor');

// Con valores reales en el entorno, la línea no los cita
const secretEnv = { ...full, SUPABASE_SERVICE_ROLE_KEY: 'sk-secreta', RESEND_API_KEY: '' };
const secretLines = [];
reportMissingEnv(secretEnv, (l) => secretLines.push(l));
assert.equal(secretLines.length, 1);
assert.ok(!secretLines[0].includes('sk-secreta'));

// --- Acceso tipado --------------------------------------------------------------------
const saved = { ...process.env };
function setEnv(vars) {
  for (const n of names) delete process.env[n];
  for (const [k, v] of Object.entries(vars)) if (v !== undefined) process.env[k] = v;
}
function restoreEnv() {
  for (const n of names) delete process.env[n];
  for (const n of names) if (saved[n] !== undefined) process.env[n] = saved[n];
}
function withEnv(vars, fn) {
  setEnv(vars);
  try {
    return fn();
  } finally {
    restoreEnv();
  }
}
withEnv({}, () => {
  assert.throws(() => publicEnv.supabaseUrl, (e) => e instanceof MissingEnvError && e.variable === 'NEXT_PUBLIC_SUPABASE_URL');
  assert.throws(() => serverEnv.supabaseServiceRoleKey, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.throws(() => serverEnv.googleClientId, /GOOGLE_CLIENT_ID/);
  assert.equal(publicEnv.vapidPublicKey, undefined);
  assert.equal(serverEnv.googleRefresh, null, 'sin Google: no conectado, sin lanzar');
});
withEnv({ NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_VAPID_PUBLIC_KEY: '' }, () => {
  assert.equal(publicEnv.supabaseUrl, 'https://x.supabase.co');
  assert.equal(publicEnv.vapidPublicKey, undefined, '"" es ausente');
});
withEnv({ GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'cs' }, () => {
  assert.deepEqual(serverEnv.googleRefresh, { clientId: 'cid', clientSecret: 'cs' });
});

// --- register(): avisa al arrancar y nunca lanza ---------------------------------------
async function runRegister(envModule, vars, runtime = 'nodejs') {
  const instrumentation = load('src/instrumentation.ts', { './lib/env': envModule });
  const out = [];
  const original = console.error;
  console.error = (...args) => out.push(args);
  const prevRuntime = process.env.NEXT_RUNTIME;
  process.env.NEXT_RUNTIME = runtime;
  setEnv(vars);
  try {
    await instrumentation.register();
  } finally {
    restoreEnv();
    console.error = original;
    if (prevRuntime === undefined) delete process.env.NEXT_RUNTIME;
    else process.env.NEXT_RUNTIME = prevRuntime;
  }
  return out;
}

const all = Object.fromEntries(names.map((n) => [n, 'valor']));
assert.equal((await runRegister(env, all)).length, 0, 'todo puesto: silencio');

const out = await runRegister(env, { ...all, APP_URL: '', RESEND_API_KEY: undefined });
assert.equal(out.length, 2, 'una línea por obligatoria que falta');
assert.deepEqual(out.map(([l]) => JSON.parse(l).variable).sort(), ['APP_URL', 'RESEND_API_KEY']);
assert.ok(out.every((args) => args.length === 1 && typeof args[0] === 'string'));

assert.equal((await runRegister(env, {}, 'edge')).length, 0, 'solo en el runtime nodejs');

// Si la validación revienta, el arranque sigue: register() resuelve y lo deja en el log
const broken = { reportMissingEnv() { throw new Error('catálogo roto'); } };
const crashed = await runRegister(broken, {});
assert.equal(crashed.length, 1);
assert.equal(JSON.parse(crashed[0][0]).msg, 'env_check_failed');

console.log('test-env: ok');
