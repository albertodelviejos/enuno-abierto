-- Registro de migraciones — 20261213202640_schema_version.sql (AUDITORIA-2026-12-13.md A4)
--
-- En CI la base sale de `supabase start` (db-tests.yml), que aplica supabase/migrations/
-- entera y apunta cada fichero en supabase_migrations.schema_migrations (versión = prefijo
-- numérico del nombre), igual que `supabase db reset` y `supabase db push`. O sea que aquí
-- la tabla tiene una fila por fichero y schema_version() tiene que dar la del último.

begin;
select plan(9);

-- Forma y permisos -------------------------------------------------------------------

select has_function('public', 'schema_version', '{}'::name[], 'existe schema_version()');

select function_returns('public', 'schema_version', '{}'::name[], 'text',
  'schema_version() devuelve text');

select is_definer('public', 'schema_version', '{}'::name[],
  'schema_version() es security definer (lee un esquema al que la API no llega)');

select ok(
  not has_function_privilege('anon', 'public.schema_version()', 'execute')
  and not has_function_privilege('authenticated', 'public.schema_version()', 'execute'),
  'ni anon ni authenticated ejecutan schema_version()');

select ok(
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
               where p.oid = 'public.schema_version()'::regprocedure
                 and a.grantee = 0 and a.privilege_type = 'EXECUTE'),
  'PUBLIC no ejecuta schema_version()');

select ok(has_function_privilege('service_role', 'public.schema_version()', 'execute'),
  'service_role (lo que usa /api/health) sí la ejecuta');

-- Lo que devuelve en la base de CI ---------------------------------------------------

select matches(public.schema_version(), '^[0-9]{14}$',
  'schema_version() devuelve una versión de 14 dígitos (no null: el CLI rellena el historial)');

select is(
  public.schema_version(),
  (select max(version) from supabase_migrations.schema_migrations),
  'schema_version() es la versión más alta del historial');

-- Esta migración se ha aplicado, así que como poco tiene que salir ella.
select ok(public.schema_version() >= '20261213202640',
  'el historial llega al menos hasta esta migración');

select * from finish();
rollback;
