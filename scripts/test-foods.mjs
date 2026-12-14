// Sin base de datos ni dependencias adicionales: node scripts/test-foods.mjs
// Comprueba qué le pide src/lib/foods.ts a Supabase (con un cliente simulado) y qué
// devuelve. Lo que filtra la base, search_foods(), lo prueba supabase/tests/11.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import Module from 'node:module';
import ts from 'typescript';
const filename = fileURLToPath(new URL('../src/lib/foods.ts', import.meta.url));
const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const loaded = new Module(filename);
loaded._compile(compiled, filename);
const { searchFoods, foodsByIds, foodCategories, FOODS_PAGE } = loaded.exports;

// Cliente simulado: apunta cada llamada y resuelve con lo que diga `answer`.
function fakeSupabase(answer) {
  const calls = [];
  const builder = (call) => {
    const b = {
      order(col) { call.order.push(col); return b; },
      range(from, to) { call.range = [from, to]; return b; },
      select(cols) { call.select = cols; return b; },
      in(col, values) { call.in = [col, values]; return b; },
      then(ok, ko) { return Promise.resolve(answer(call)).then(ok, ko); },
    };
    return b;
  };
  return {
    calls,
    rpc(fn, args, opts) {
      const call = { kind: 'rpc', fn, args, opts, order: [] };
      calls.push(call);
      return builder(call);
    },
    from(table) {
      const call = { kind: 'from', table, order: [] };
      calls.push(call);
      return builder(call);
    },
  };
}

assert.equal(FOODS_PAGE, 80, 'la biblioteca enseña los 80 primeros, como antes');

// searchFoods: texto recortado, total exacto, por nombre (e id para desempatar), una página
{
  const sb = fakeSupabase(() => ({ data: [{ id: 1, name: 'Arroz' }], count: 312, error: null }));
  const r = await searchFoods(sb, '  arroz ', 80);
  assert.equal(sb.calls.length, 1);
  const [c] = sb.calls;
  assert.equal(c.fn, 'search_foods');
  assert.deepEqual(c.args, { p_query: 'arroz' });
  assert.deepEqual(c.opts, { count: 'exact' });
  assert.deepEqual(c.order, ['name', 'id']);
  assert.deepEqual(c.range, [0, 79]);
  assert.deepEqual(r, { items: [{ id: 1, name: 'Arroz' }], count: 312, error: null });
}
// sin datos (o con error) no revienta: lista vacía y total 0, y el error se devuelve
{
  const err = { message: 'function search_foods does not exist' };
  const r = await searchFoods(fakeSupabase(() => ({ data: null, count: null, error: err })), '', 6);
  assert.deepEqual(r, { items: [], count: 0, error: err });
}

// foodsByIds: sin repetidos, en tandas de 200, y todo junto al final
{
  const ids = [...Array(450).keys()].map((i) => i + 1);
  const sb = fakeSupabase((call) => ({
    data: call.in[1].map((id) => ({ id })),
    error: null,
  }));
  const foods = await foodsByIds(sb, [...ids, 1, 2, 3]);
  assert.equal(sb.calls.length, 3);
  assert.ok(sb.calls.every((c) => c.table === 'foods' && c.select === '*' && c.in[0] === 'id'));
  assert.deepEqual(sb.calls.map((c) => c.in[1].length), [200, 200, 50]);
  assert.deepEqual(foods.map((f) => f.id), ids);
}
// sin ids no hay petición; una tanda fallida no tumba las demás
{
  const sb = fakeSupabase(() => ({ data: [], error: null }));
  assert.deepEqual(await foodsByIds(sb, []), []);
  assert.equal(sb.calls.length, 0);
  const flaky = fakeSupabase((call) =>
    call.in[1][0] === 1 ? { data: null, error: { message: 'x' } } : { data: [{ id: 201 }], error: null });
  assert.deepEqual(await foodsByIds(flaky, [...Array(250).keys()].map((i) => i + 1)), [{ id: 201 }]);
}

// foodCategories: el orden de antes (sort() de JS: mayúsculas y tildes detrás), y [] si falla
{
  const sb = fakeSupabase(() => ({ data: ['lácteos', 'Verduras', 'carnes', 'Ácidos'], error: null }));
  assert.deepEqual(await foodCategories(sb), ['Verduras', 'carnes', 'lácteos', 'Ácidos']);
  assert.equal(sb.calls[0].fn, 'food_categories');
  assert.deepEqual(await foodCategories(fakeSupabase(() => ({ data: null, error: { message: 'x' } }))), []);
}

console.log('OK: búsqueda paginada, alimentos por id en tandas y categorías en el orden de antes.');
