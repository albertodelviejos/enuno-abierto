-- Registro de migraciones: qué versión de esquema tiene la base — docs/AUDITORIA-2026-12-13.md A4
--
-- Aplicada en producción el 13-dic-2026, 20:26 UTC. Solo añade una función; la app Flutter no la usa ni la puede llamar.
-- Test: supabase/tests/10_schema_version_test.sql. Guía: docs/MIGRACIONES.md.
--
-- Hasta ahora qué migraciones había en producción se sabía por prosa (comentarios,
-- BACKLOG.md). public.schema_version() devuelve la versión más alta registrada en
-- supabase_migrations.schema_migrations, la tabla que rellenan `supabase db push`,
-- `supabase start`/`db reset` y apply_migration del MCP. /api/health la compara con la
-- que espera el código (src/lib/schema-expected.ts) y responde 503 si la base va por detrás.
--
-- Ojo: es la MÁS ALTA, no la lista. Una migración intermedia que no se aplicó no se ve
-- aquí; para eso está `supabase migration list` (docs/MIGRACIONES.md).
--
-- Solo service_role: el número de versión no es secreto, pero tampoco hace falta que lo
-- lea nadie más, y así no crece la lista de funciones de anon (test 05).
--
-- Comprobar después de aplicar (solo lectura):
--   select public.schema_version();   → '20261213202640' o posterior

create or replace function public.schema_version()
returns text
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  -- Las versiones son números como texto ('20261213175505'). Ordenar por longitud y luego
  -- por texto es ordenar como número, sin castear (un cast fallaría con un nombre raro).
  return (
    select version
      from supabase_migrations.schema_migrations
     order by length(version) desc, version desc
     limit 1
  );
exception
  -- Una base sin historial (creada a mano, sin CLI ni MCP) no tiene versión: null, y
  -- /api/health lo trata como "no se sabe" (503). Cualquier otro error sí se propaga.
  when undefined_table or invalid_schema_name then
    return null;
end;
$$;

revoke all on function public.schema_version() from public, anon, authenticated;
grant execute on function public.schema_version() to service_role;
