-- Multi-tenant Fase 1 — account_id NOT NULL (cierre)
-- Endurece el aislamiento: ninguna fila tenant puede quedar sin account. En el pool las
-- tablas están vacías al aplicar (el ETL carga después estampando account_id por instancia),
-- así que el SET NOT NULL es instantáneo. A partir de aquí, un insert de servicio sin
-- contexto de account falla en alto (fail-fast) en vez de crear una fila huérfana invisible.
--
-- Excepciones (siguen nullable):
--   - exercises, foods, message_templates, metric_defs, achievement_defs
--                      → catálogos globales-o-propios (null = base compartida; ver 713)
--   - profiles         → un staff puede existir sin account hasta que se le asigna
--                        (rama huérfana de handle_new_user)

do $$
declare
  t text;
begin
  for t in
    select table_name
    from information_schema.columns
    where table_schema = 'public'
      and column_name = 'account_id'
      and is_nullable = 'YES'
      and table_name not in (
        'exercises', 'foods', 'profiles',
        'message_templates', 'metric_defs', 'achievement_defs'
      )
  loop
    -- filas seed huérfanas (account_id null) son invisibles bajo la RLS restrictive
    -- (muertas); se borran antes de endurecer la columna
    execute format('delete from public.%I where account_id is null', t);
    execute format('alter table public.%I alter column account_id set not null', t);
  end loop;
end $$;
