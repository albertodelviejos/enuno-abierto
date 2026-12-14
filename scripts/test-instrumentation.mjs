// Sin base de datos ni dependencias adicionales: node scripts/test-instrumentation.mjs
//
// onRequestError tiene que escribir UNA línea JSON por error y nada de lo que pueda llevar
// secretos: ni cabeceras, ni cookies, ni la query string, ni el UUID de un enlace de
// onboarding o de formulario (que hace de contraseña).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const filename = fileURLToPath(new URL('../src/instrumentation.ts', import.meta.url));
const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const loaded = new Module(filename);
loaded._compile(compiled, filename);
const { onRequestError } = loaded.exports;

function capture(err, request, context) {
  const lines = [];
  const original = console.error;
  console.error = (...args) => lines.push(args);
  try {
    onRequestError(err, request, context);
  } finally {
    console.error = original;
  }
  assert.equal(lines.length, 1, 'una sola llamada a console.error por error');
  assert.equal(lines[0].length, 1, 'un solo argumento: la línea JSON');
  const [line] = lines[0];
  assert.equal(typeof line, 'string');
  assert.ok(!line.includes('\n'), 'una sola línea');
  return { line, entry: JSON.parse(line) };
}

const TOKEN = '0b9c2f1e-1234-4abc-8def-0123456789ab';
const request = {
  path: `/onboarding/${TOKEN}?code=codigo-oauth&email=ana@example.com#frag`,
  method: 'GET',
  headers: {
    cookie: 'sb-access-token=cookie-secreta',
    authorization: 'Bearer cabecera-secreta',
  },
};
const context = {
  routerKind: 'App Router',
  routePath: '/onboarding/[token]/page',
  routeType: 'render',
  renderSource: 'react-server-components',
  revalidateReason: undefined,
};

const err = Object.assign(new Error('x'.repeat(2000)), { digest: '1234567890' });
const { line, entry } = capture(err, request, context);

for (const secret of [TOKEN, 'codigo-oauth', 'ana@example.com', 'cookie-secreta', 'cabecera-secreta', 'frag']) {
  assert.ok(!line.includes(secret), `no aparece ${secret}`);
}
assert.equal(entry.level, 'error');
assert.equal(entry.msg, 'request_error');
assert.equal(entry.method, 'GET');
assert.equal(entry.path, '/onboarding/:id');
assert.equal(entry.route, '/onboarding/[token]/page');
assert.equal(entry.routeType, 'render');
assert.equal(entry.renderSource, 'react-server-components');
assert.equal(entry.digest, '1234567890');
assert.equal(entry.name, 'Error');
assert.equal(entry.message.length, 500, 'mensaje recortado');
assert.ok(entry.stack.split('\n').length <= 10, 'stack recortado');
assert.equal(entry.headers, undefined);
assert.equal(entry.body, undefined);

// Las palabras de la ruta se quedan: solo se tapan los segmentos opacos.
const panel = capture(new Error('fallo'), { path: '/clientes/nuevo', method: 'POST', headers: {} }, {
  ...context, routePath: '/(app)/clientes/nuevo/page', routeType: 'action',
}).entry;
assert.equal(panel.path, '/clientes/nuevo');
assert.equal(panel.digest, undefined);

// Lo lanzado puede no ser un Error.
const raro = capture('cadena lanzada', { path: '/api/cron/sesiones', method: 'GET', headers: {} }, {
  ...context, routePath: '/api/cron/sesiones/route', routeType: 'route', renderSource: undefined,
}).entry;
assert.equal(raro.name, 'string');
assert.equal(raro.message, 'cadena lanzada');
assert.equal(raro.stack, undefined);

console.log('ok: una línea JSON por error, sin cabeceras, cookies, query ni tokens en la ruta');
