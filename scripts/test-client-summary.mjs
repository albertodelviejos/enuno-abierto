// Sin base de datos ni dependencias adicionales: node scripts/test-client-summary.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import Module, { createRequire } from 'node:module';
import ts from 'typescript';
// Transpila al vuelo cada .ts que se cargue: client-summary.ts y su import de ./dates
Module._extensions['.ts'] = (module, filename) => {
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  module._compile(compiled, filename);
};
const filename = fileURLToPath(new URL('../src/lib/client-summary.ts', import.meta.url));
const { weekDates, weeklyTraining, compareAnswers, answerText } = createRequire(import.meta.url)(filename);

// En Madrid ya es lunes; en UTC aún es domingo. También cruza de año.
const week = weekDates(new Date('2025-12-28T23:30:00Z'), 'Europe/Madrid');
assert.equal(week.today, '2025-12-29');
assert.deepEqual(week.days, ['2025-12-29', '2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04']);
// El cambio de hora no añade ni quita un día civil.
assert.deepEqual(weekDates(new Date('2026-03-29T01:30:00Z'), 'Europe/Madrid').days,
  ['2026-03-23', '2026-03-24', '2026-03-25', '2026-03-26', '2026-03-27', '2026-03-28', '2026-03-29']);
assert.deepEqual(weeklyTraining([], week.days, '2026-01-01'), { planned: 0, completed: 0, overdue: 0, skipped: 0 });
assert.deepEqual(weeklyTraining([
  { date: '2025-12-28', status: 'pendiente' }, // fuera de la semana
  { date: '2025-12-29', status: 'completada' },
  { date: '2025-12-30', status: 'pendiente' },
  { date: '2025-12-31', status: 'saltada' },
  { date: '2026-01-01', status: 'pendiente' }, // hoy no está vencida
  { date: '2026-01-03', status: 'pendiente' }, // futuro, sábado
  { date: '2026-01-04', status: 'completada' }, // domingo
], week.days, '2026-01-01'), { planned: 6, completed: 2, overdue: 1, skipped: 1 });

const form = { fields: [{ key: 'energy', label: 'Energía' }, { key: 'new', label: 'Nueva pregunta' }] };
const left = { form_id: 'checkin', answers: { energy: '0', retired: 'Respuesta histórica', blank: '' } };
const right = { form_id: 'checkin', answers: { energy: '0', new: 'Sí', blank: '' } };
const rows = compareAnswers(form, left, right);
assert.equal(rows.find(r => r.key === 'energy').changed, false);
assert.equal(rows.find(r => r.key === 'energy').left, '0');
assert.equal(rows.find(r => r.key === 'retired').left, 'Respuesta histórica');
assert.equal(rows.find(r => r.key === 'retired').right, undefined);
assert.equal(rows.find(r => r.key === 'retired').label, 'retired');
assert.equal(rows.find(r => r.key === 'new').changed, true);
assert.equal(rows.find(r => r.key === 'blank').changed, false);
assert.deepEqual(compareAnswers(form, left, { ...right, form_id: 'different' }), []);
assert.equal(compareAnswers(undefined, left, right).length, 4);

// form_submissions.answers es jsonb que el cliente inserta directamente: puede traer
// números, booleanos, listas, objetos o null. Todo sale como texto y nada revienta.
assert.equal(answerText('hola'), 'hola');
assert.equal(answerText(7), '7');
assert.equal(answerText(0), '0', 'un cero no es «sin respuesta»');
assert.equal(answerText(false), 'false');
assert.equal(answerText(null), '');
assert.equal(answerText(undefined), '');
assert.equal(answerText(['a', 2, null]), 'a, 2');
assert.equal(answerText({ kg: 80 }), '{"kg":80}');
const raw = { form_id: 'checkin', answers: { energy: 7, sleep: null, tags: ['a', 'b'], same: 5 } };
const raw2 = { form_id: 'checkin', answers: { energy: '8', sleep: '', tags: ['a', 'b'], same: '5' } };
const rawRows = compareAnswers(form, raw, raw2);
const row = (k) => rawRows.find((r) => r.key === k);
assert.deepEqual([row('energy').left, row('energy').right, row('energy').changed], ['7', '8', true]);
assert.deepEqual([row('sleep').left, row('sleep').right, row('sleep').changed], ['', '', false], 'null y vacío: los dos sin respuesta');
assert.equal(row('tags').changed, false, 'listas iguales no salen como diferentes');
assert.equal(row('same').changed, false, '5 y "5" son la misma respuesta');
for (const r of rawRows) {
  for (const v of [r.left, r.right]) assert.ok(v === undefined || typeof v === 'string', `${r.key}: texto o ausente`);
}
// answers que no es un objeto: sin filas, sin excepción
assert.deepEqual(compareAnswers(form, { form_id: 'x', answers: null }, { form_id: 'x', answers: [1] }), []);
console.log('OK: límites de semana, cambio horario, cumplimiento, respuestas históricas y respuestas que no son texto.');
