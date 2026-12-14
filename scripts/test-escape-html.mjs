// Sin red ni base de datos: node scripts/test-escape-html.mjs
//
// Datos de usuario en correos (P3 de la auditoría de diciembre de 2026): el helper
// escapeHtml y las plantillas de src/lib/emails.ts que lo usan. Un nombre, un título de
// sesión o un lugar con HTML tiene que llegar al correo como texto.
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
const src = (f) => fileURLToPath(new URL(`../src/lib/${f}`, import.meta.url));
const { escapeHtml, emailSubject, httpUrl } = require(src('escape-html.ts'));
const { accessEmail, waitlistPromotedEmail, sessionCancelledEmail, firstName } =
  require(src('emails.ts'));

// --- escapeHtml ---------------------------------------------------------------------------
assert.equal(escapeHtml('<script>alert("x")</script>'),
  '&#60;script&#62;alert(&#34;x&#34;)&#60;/script&#62;');
assert.equal(escapeHtml(`Tom & "Jerry" 'Co'`), 'Tom &#38; &#34;Jerry&#34; &#39;Co&#39;');
assert.equal(escapeHtml('&#60;'), '&#38;#60;', 'lo ya escapado se vuelve a escapar: no se decodifica');
assert.equal(escapeHtml('Ana López ñ 💪'), 'Ana López ñ 💪', 'el texto normal no cambia');
assert.equal(escapeHtml(null), '');
assert.equal(escapeHtml(undefined), '');
assert.equal(escapeHtml(42), '42', 'lo que no es string se convierte, no revienta');
// dentro de un atributo entre comillas no se puede cerrar la comilla
assert.ok(!escapeHtml('" onmouseover="x').includes('"'));
assert.ok(!escapeHtml("' onmouseover='x").includes("'"));

// --- emailSubject -------------------------------------------------------------------------
assert.equal(emailSubject('Hola\r\nBcc: otro@x.com'), 'Hola Bcc: otro@x.com', 'sin saltos de línea');
assert.equal(emailSubject('  Ana\t<b>López</b>  '), 'Ana <b>López</b>', 'texto plano: no se escapa a entidades');
assert.equal(emailSubject('a\u0000b\u2028c'), 'a b c', 'sin caracteres de control');
assert.equal(emailSubject('x'.repeat(300)).length, 200, 'longitud acotada');
assert.equal(emailSubject(undefined), '');

// --- httpUrl ------------------------------------------------------------------------------
assert.equal(httpUrl('https://meet.google.com/abc-defg-hij'), 'https://meet.google.com/abc-defg-hij');
assert.equal(httpUrl(' http://zoom.us/j/1 '), 'http://zoom.us/j/1');
assert.equal(httpUrl('javascript:alert(1)'), null);
assert.equal(httpUrl('data:text/html,<script>alert(1)</script>'), null);
assert.equal(httpUrl('JaVaScRiPt:alert(1)'), null);
assert.equal(httpUrl('no es una url'), null);
assert.equal(httpUrl(''), null);
assert.equal(httpUrl(null), null);
assert.equal(httpUrl(123), null);

// --- firstName ----------------------------------------------------------------------------
assert.equal(firstName('Ana María López'), 'Ana');
assert.equal(firstName('  '), '');
assert.equal(firstName(null, 'hola'), 'hola');

// --- Plantillas ---------------------------------------------------------------------------
const EVIL = '<img src=x onerror=alert(1)>';
const noRawTag = (html, what) =>
  assert.ok(!/<img|<script|onerror=alert\(1\)>/i.test(html.replace(/&#60;img src=x onerror=alert\(1\)&#62;/g, '')),
    `${what}: ninguna etiqueta del usuario sobrevive`);

{
  const e = accessEmail({ fullName: `${EVIL} Pérez`, brandName: 'Coach "<b>X</b>"', link: 'https://a.enuno.app/auth/confirm?token_hash=t&type=magiclink&next=/panel' });
  assert.ok(e.html.includes('Hola &#60;img src=x onerror=alert(1)&#62;,') === false, 'el nombre se corta en el primer espacio');
  assert.ok(e.html.includes('Hola &#60;img,'), 'el primer nombre va escapado');
  assert.ok(e.html.includes('<b>Coach &#34;&#60;b&#62;X&#60;/b&#62;&#34;</b>'), 'la marca va escapada');
  assert.ok(e.html.includes('href="https://a.enuno.app/auth/confirm?token_hash=t&#38;type=magiclink&#38;next=/panel"'),
    'el enlace va escapado en el atributo');
  assert.equal(e.subject, '<img, ya tienes acceso al panel de Coach "<b>X</b>"', 'el asunto es texto plano');
  noRawTag(e.html, 'acceso');
  assert.ok(accessEmail({ fullName: '', brandName: 'B', link: 'https://x' }).html.startsWith('<p>Hola hola,'));
}

{
  const session = { title: EVIL, starts_at: '2026-12-14T09:00:00Z', kind: 'presencial', location: '<a href="https://phish.test">Gimnasio</a>' };
  const e = waitlistPromotedEmail({ fullName: 'Eva <i>Ruiz</i>', session, url: 'https://coach.enuno.app/app/reservas' });
  assert.ok(e.html.includes('<b>&#60;img src=x onerror=alert(1)&#62;</b>'), 'el título va escapado');
  assert.ok(e.html.includes('Lugar: &#60;a href=&#34;https://phish.test&#34;&#62;Gimnasio&#60;/a&#62;'), 'el lugar va escapado');
  assert.ok(!e.html.includes('href="https://phish.test"'), 'sin enlace colado desde el lugar');
  assert.ok(e.html.includes('lunes, 14 de diciembre, 10:00'), 'la hora sale en Madrid');
  assert.ok(e.html.includes('<a href="https://coach.enuno.app/app/reservas">Ver mis reservas</a>'));
  assert.equal(e.subject, `Eva, ¡tienes plaza en ${EVIL}!`);
  noRawTag(e.html, 'plaza liberada');

  const online = waitlistPromotedEmail({ fullName: 'Eva', url: 'https://x/app/reservas',
    session: { ...session, kind: 'online', meet_link: 'javascript:alert(1)' } });
  assert.ok(!online.html.includes('javascript:'), 'un enlace de Meet que no es http(s) no se pinta');
  const meet = waitlistPromotedEmail({ fullName: 'Eva', url: 'https://x/app/reservas',
    session: { ...session, kind: 'online', meet_link: 'https://meet.google.com/a"b' } });
  assert.ok(meet.html.includes('<a href="https://meet.google.com/a%22b">'), 'el de verdad sí, normalizado');
}

{
  const e = sessionCancelledEmail({ name: `${EVIL} X`, session: { title: '"Yoga" & <Pilates>', starts_at: '2026-07-01T16:30:00Z' }, url: 'https://c.enuno.app/app/reservas' });
  assert.ok(e.html.includes('<b>&#34;Yoga&#34; &#38; &#60;Pilates&#62;</b> del miércoles, 1 de julio, 18:30'));
  assert.equal(e.subject, 'Sesión cancelada: "Yoga" & <Pilates>');
  noRawTag(e.html, 'sesión cancelada');
  const sinSesion = sessionCancelledEmail({ name: 'Ana', session: null, url: 'https://c/app/reservas' });
  assert.ok(sinSesion.html.includes('La sesión <b></b> se ha cancelado'), 'sin sesión sale igual, sin hora');
}

console.log('OK: escapeHtml, asunto en texto plano, enlaces solo http(s) y plantillas de correo escapadas.');
