// Sin red, sin base de datos ni dependencias adicionales: node scripts/test-service-role.mjs
//
// A7: el cliente con service role (src/lib/supabase/admin.ts) solo se importa desde la
// lista blanca SERVICE_ROLE_FILES de eslint.config.mjs. Comprueba que la regla salta
// (import estático, dinámico, relativo) y no por un `import type`, y que la lista no tiene
// entradas de más: un fichero que ya no lo usa sale de ella.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { SERVICE_ROLE_FILES } from '../eslint.config.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const eslint = new ESLint({ cwd: root });

async function adminErrors(code, filePath) {
  const [result] = await eslint.lintText(code, { filePath: path.join(root, filePath) });
  assert.equal(result.fatalErrorCount ?? 0, 0, `${filePath}: ${JSON.stringify(result.messages)}`);
  return result.messages.filter((m) => /service role/.test(m.message)).length;
}

const NEW_ROUTE = 'src/app/api/nueva/route.ts';
const value = 'import { adminClient } from "@/lib/supabase/admin";\nexport const a = adminClient;\n';

// Fuera de la lista: prohibido, se importe como se importe
assert.equal(await adminErrors(value, NEW_ROUTE), 1, 'import estático');
assert.equal(
  await adminErrors('export async function f() {\n  const m = await import("@/lib/supabase/admin");\n  return m;\n}\n', NEW_ROUTE),
  1,
  'import dinámico'
);
assert.equal(
  await adminErrors('import { adminClient } from "../../../lib/supabase/admin";\nexport const a = adminClient;\n', NEW_ROUTE),
  1,
  'ruta relativa'
);
assert.equal(
  await adminErrors('import { adminClient } from "./admin";\nexport const a = adminClient;\n', 'src/lib/supabase/otro.ts'),
  1,
  './admin desde src/lib/supabase'
);
assert.equal(await adminErrors(value, 'src/app/(app)/panel/page.tsx'), 1, 'página del panel');
// Un import type no crea el cliente: permitido
assert.equal(
  await adminErrors('import type { AdminClient } from "@/lib/supabase/admin";\nexport type A = AdminClient;\n', NEW_ROUTE),
  0,
  'import type'
);
// Otros módulos que se llaman parecido, no
assert.equal(
  await adminErrors('import { createClient } from "@/lib/supabase/server";\nexport const c = createClient;\n', NEW_ROUTE),
  0
);

// En la lista: permitido (también con corchetes en la ruta y con import dinámico)
assert.equal(await adminErrors(value, 'src/app/api/stripe/webhook/[account]/route.ts'), 0);
assert.equal(await adminErrors(value, 'src/app/(app)/ajustes/page.tsx'), 0);
assert.equal(
  await adminErrors('export async function f() {\n  const m = await import("@/lib/supabase/admin");\n  return m;\n}\n', 'src/app/api/ia/route.ts'),
  0
);
// …y las reglas de fechas (A14) siguen ahí
{
  const [result] = await eslint.lintText('export const d = new Date().toISOString().slice(0, 10);\n', {
    filePath: path.join(root, 'src/app/api/cron/logros/route.ts'),
  });
  assert.equal(result.messages.filter((m) => m.ruleId === 'no-restricted-syntax').length, 1, 'A14 en la lista blanca');
}

// Cada entrada existe, explica su porqué e importa de verdad el cliente (no solo el tipo)
const valueImport = /^import\s+(?!type\b)[^;]*from\s+["'][^"']*supabase\/admin["']|import\(\s*["'][^"']*supabase\/admin["']\s*\)/m;
for (const [file, why] of Object.entries(SERVICE_ROLE_FILES)) {
  assert.ok(typeof why === 'string' && why.trim().length > 10, `${file}: falta el porqué`);
  const abs = path.join(root, file);
  assert.ok(fs.existsSync(abs), `${file} está en SERVICE_ROLE_FILES pero no existe`);
  assert.match(fs.readFileSync(abs, 'utf8'), valueImport, `${file} ya no usa el cliente con service role: quítalo de la lista`);
}

console.log('test-service-role: ok');
