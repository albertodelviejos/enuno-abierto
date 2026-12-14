// Sin red ni base de datos: node scripts/test-account-url.mjs
//
// accountUrl() (A9 de la auditoría de diciembre de 2026): el enlace de un correo o de un
// pago sale con el host del negocio dueño del dato, resuelto como account_by_host() pero
// al revés —dominio propio y, si no, <slug>.enuno.app— y nunca con un host inyectado.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

Module._extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  });
  module._compile(outputText, filename);
};
const require = createRequire(import.meta.url);
const file = fileURLToPath(new URL('../src/lib/account-url.ts', import.meta.url));
const { accountUrl, accountOrigin, SITE_URL, PLATFORM_DOMAIN } = require(file);

assert.equal(SITE_URL, 'https://enuno.app');
assert.equal(PLATFORM_DOMAIN, 'enuno.app');

// --- Resolución (las cuentas de docs/INSTANCIAS.md) -----------------------------------------
assert.equal(accountUrl({ slug: 'alejandro', custom_domain: null }, '/app/reservas'),
  'https://alejandro.enuno.app/app/reservas', 'sin dominio propio: subdominio del slug');
assert.equal(accountUrl({ slug: 'enuno', custom_domain: 'enuno.app' }, '/app'),
  'https://enuno.app/app', 'la cuenta de la plataforma tiene enuno.app como dominio propio');
assert.equal(accountUrl({ slug: 'joan', custom_domain: 'www.joanfitness.es' }, '/pago/1'),
  'https://www.joanfitness.es/pago/1', 'el dominio propio gana al slug, como en account_by_host');
assert.equal(accountUrl({ slug: 'Demo', custom_domain: '  ' }, '/'), 'https://demo.enuno.app/',
  'dominio vacío: cae al slug, en minúsculas');
assert.equal(accountUrl({ slug: 'a', custom_domain: 'Coach.Example.COM.' }, '/x'),
  'https://coach.example.com/x', 'dominio normalizado (minúsculas, sin punto final)');
assert.equal(accountUrl({ slug: 'mi-coach-2' }), 'https://mi-coach-2.enuno.app/', 'ruta por defecto: /');
assert.equal(accountOrigin({ slug: 'demo' }), 'https://demo.enuno.app', 'el origen va sin barra final');

// --- Sin negocio o con valores que no son un host: enuno.app ------------------------------
assert.equal(accountUrl(null, '/app'), 'https://enuno.app/app');
assert.equal(accountUrl(undefined, '/app'), 'https://enuno.app/app');
assert.equal(accountUrl({}, '/app'), 'https://enuno.app/app');
for (const custom_domain of [
  'evil.com/phish?',            // cambiaría la ruta
  'evil.com"><script>',         // saldría del atributo
  'user@evil.com',              // userinfo: el host real sería evil.com
  'evil.com:8080',              // puerto
  'https://evil.com',           // con esquema
  'localhost',                  // sin TLD
  '-mal.com',                   // label que empieza por guion
  'a..b.com',
  `${'a'.repeat(64)}.com`,      // label de más de 63
]) {
  assert.equal(accountUrl({ slug: 'coach', custom_domain }, '/app'), 'https://coach.enuno.app/app',
    `dominio inválido ignorado: ${custom_domain}`);
}
for (const slug of ['evil.com/', 'a b', 'coach.evil', '-coach', 'coach-', '', 'ñandú']) {
  assert.equal(accountUrl({ slug }, '/app'), 'https://enuno.app/app', `slug inválido ignorado: ${slug}`);
}

// --- La ruta no puede cambiar el host -------------------------------------------------------
assert.equal(accountUrl({ slug: 'c' }, '/auth/confirm?token_hash=a%2Fb&type=magiclink&next=/panel'),
  'https://c.enuno.app/auth/confirm?token_hash=a%2Fb&type=magiclink&next=/panel', 'con query');
for (const bad of ['app', '//evil.com/x', '/\\evil.com', 'https://evil.com', '']) {
  assert.throws(() => accountUrl({ slug: 'c' }, bad), /ruta no válida/, `ruta rechazada: ${bad}`);
}
// y lo que sale se parsea con el host esperado
assert.equal(new URL(accountUrl({ slug: 'c' }, '/@evil.com')).host, 'c.enuno.app');

console.log('OK: dominio propio, subdominio, caída a enuno.app y hosts o rutas inyectados rechazados.');
