// Sin red ni Storage: node scripts/test-uploads.mjs
//
// Tipos de las subidas a Storage (P3 de la auditoría de diciembre de 2026): sin tipo del
// navegador se deduce de la extensión, lo que no está en la lista del bucket se rechaza
// antes de subir, y el `accept` de los inputs no ofrece SVG ni HTML.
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
const file = fileURLToPath(new URL('../src/lib/uploads.ts', import.meta.url));
const { PHOTO_TYPES, CHAT_ATTACHMENT_TYPES, acceptFor, uploadContentType, extensionFor } = require(file);

const photo = (name, type) => uploadContentType({ name, type }, PHOTO_TYPES);
const chat = (name, type) => uploadContentType({ name, type }, CHAT_ATTACHMENT_TYPES);

// --- Las listas: las del encargo para los buckets --------------------------------------------
assert.deepEqual([...PHOTO_TYPES], ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif']);
for (const t of PHOTO_TYPES) assert.ok(CHAT_ATTACHMENT_TYPES.includes(t), `el chat admite las fotos: ${t}`);
assert.ok(CHAT_ATTACHMENT_TYPES.includes('application/pdf'));
for (const list of [PHOTO_TYPES, CHAT_ATTACHMENT_TYPES]) {
  for (const t of list) {
    assert.ok(!/svg|html|xml|javascript/.test(t), `nada que el navegador ejecute: ${t}`);
    assert.equal(t, t.toLowerCase());
  }
}

// --- Con el tipo del navegador --------------------------------------------------------------
assert.equal(photo('IMG_1.jpg', 'image/jpeg'), 'image/jpeg');
assert.equal(photo('a.png', 'IMAGE/PNG'), 'image/png', 'en minúsculas');
assert.equal(photo('a.jpg', 'image/jpg'), 'image/jpeg', 'alias');
assert.equal(photo('a.svg', 'image/svg+xml'), null, 'SVG fuera');
assert.equal(photo('a.html', 'text/html'), null, 'HTML fuera');
assert.equal(photo('foto.png', 'text/html'), null, 'manda el tipo, no la extensión');
assert.equal(photo('a.pdf', 'application/pdf'), null, 'un PDF no es una foto de progreso');
assert.equal(chat('a.pdf', 'application/pdf'), 'application/pdf');
assert.equal(chat('nota', 'audio/webm;codecs=opus'), 'audio/webm', 'sin parámetros de códec');
assert.equal(chat('nota', 'audio/ogg; codecs=opus'), 'audio/ogg');
assert.equal(chat('nota', 'audio/mp4'), 'audio/mp4', 'la nota de voz de Safari');
assert.equal(chat('voz.m4a', 'audio/x-m4a'), 'audio/mp4', 'alias de m4a');
assert.equal(chat('v.mov', 'video/quicktime'), 'video/quicktime');
assert.equal(chat('x.svg', 'image/svg+xml'), null);
assert.equal(chat('x.html', 'text/html'), null);
assert.equal(chat('x.js', 'text/javascript'), null);
assert.equal(chat('x.exe', 'application/x-msdownload'), null);

// --- Sin tipo: por la extensión ---------------------------------------------------------------
assert.equal(photo('IMG_4031.HEIC', ''), 'image/heic', 'HEIC en Chrome de escritorio llega sin tipo');
assert.equal(photo('x.heif', undefined), 'image/heif');
assert.equal(photo('x.jpeg', 'application/octet-stream'), 'image/jpeg', 'octet-stream cuenta como sin tipo');
assert.equal(photo('x.webp', null), 'image/webp');
assert.equal(photo('sin-extension', ''), null);
assert.equal(photo('x.svg', ''), null, 'por extensión tampoco entra un SVG');
assert.equal(photo('x.html', ''), null);
assert.equal(photo('x.pdf', ''), null);
assert.equal(chat('informe.PDF', ''), 'application/pdf');
assert.equal(chat('audio.mp3', ''), 'audio/mpeg');
assert.equal(chat('clip.mp4', ''), 'video/mp4');
assert.equal(chat('raro.jpg.html', ''), null, 'cuenta la última extensión');

// --- accept ---------------------------------------------------------------------------------
const photoAccept = acceptFor(PHOTO_TYPES);
assert.equal(photoAccept, 'image/jpeg,image/png,image/webp,image/gif',
  'sin HEIC para que iOS convierta a JPEG; nunca image/*');
const chatAccept = acceptFor(CHAT_ATTACHMENT_TYPES);
for (const accept of [photoAccept, chatAccept]) {
  assert.ok(!accept.includes('*'), 'sin comodines: image/* incluye SVG');
  assert.ok(!/svg|html/.test(accept));
}
assert.ok(chatAccept.includes('application/pdf') && chatAccept.includes('audio/webm'));

// --- Extensión de la nota de voz --------------------------------------------------------------
assert.equal(extensionFor('audio/webm'), 'webm');
assert.equal(extensionFor('audio/mp4'), 'm4a');
assert.equal(extensionFor('audio/ogg'), 'ogg');
assert.equal(extensionFor(''), 'bin');

console.log('OK: tipos de subida por navegador o extensión, sin SVG ni HTML, y accept sin comodines.');
