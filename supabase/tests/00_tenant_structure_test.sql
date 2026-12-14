-- Meta-test estructural del aislamiento multi-tenant.
-- Falla el build si CUALQUIER tabla con account_id (salvo los catálogos globales) no tiene
-- RLS activada + la policy restrictive tenant_isolation + el trigger de auto-stamp.
-- Esto es lo que impide que nadie añada una tabla de negocio sin aislarla.
--
-- Ojo con information_schema.columns: incluye VISTAS. Las vistas con account_id
-- (program_summaries, routine_summaries) no pueden tener policy, RLS ni trigger, y no les
-- hace falta: son security_invoker, así que heredan la RLS de sus tablas base. Sin filtrar
-- a BASE TABLE, los tests 1, 3 y 4 fallaban siempre por esas dos vistas — y un meta-test
-- que siempre está rojo no protege de nada.

begin;
select plan(5);

-- 1. Toda tabla tenant (account_id, ≠ catálogos globales) tiene policy tenant_isolation
select is(
  (select count(*)::int
   from information_schema.columns c
   join information_schema.tables t
     on t.table_schema = c.table_schema
    and t.table_name = c.table_name
    and t.table_type = 'BASE TABLE'
   where c.table_schema = 'public'
     and c.column_name = 'account_id'
     and c.table_name not in (
       'exercises', 'foods',
       'message_templates', 'metric_defs', 'achievement_defs')  -- globales-o-propios (713)
     and not exists (
       select 1 from pg_policies p
       where p.schemaname = 'public'
         and p.tablename = c.table_name
         and p.policyname = 'tenant_isolation'
     )),
  0,
  'Toda tabla tenant tiene la policy tenant_isolation'
);

-- 2. Esa policy es RESTRICTIVE (si fuese permissive, se sumaría con OR en vez de restar)
select is(
  (select count(*)::int
   from pg_policies p
   where p.schemaname = 'public'
     and p.policyname = 'tenant_isolation'
     and p.permissive <> 'RESTRICTIVE'),
  0,
  'La policy tenant_isolation es RESTRICTIVE en todas'
);

-- 3. RLS activada en toda tabla tenant
select is(
  (select count(*)::int
   from information_schema.columns c
   join pg_class rel on rel.relname = c.table_name
   join pg_namespace n on n.oid = rel.relnamespace and n.nspname = 'public'
   where c.table_schema = 'public'
     and c.column_name = 'account_id'
     and rel.relkind = 'r'                      -- solo tablas ordinarias, no vistas
     and c.table_name not in ('exercises', 'foods')
     and rel.relrowsecurity = false),
  0,
  'RLS activada en todas las tablas tenant'
);

-- 4. Trigger de auto-stamp en toda tabla tenant excepto profiles
select is(
  (select count(*)::int
   from information_schema.columns c
   join information_schema.tables t
     on t.table_schema = c.table_schema
    and t.table_name = c.table_name
    and t.table_type = 'BASE TABLE'
   where c.table_schema = 'public'
     and c.column_name = 'account_id'
     and c.table_name not in ('profiles')            -- account viene de la invitación
     and not exists (
       select 1
       from pg_trigger tg
       join pg_class rel on rel.oid = tg.tgrelid
       join pg_namespace n on n.oid = rel.relnamespace and n.nspname = 'public'
       where rel.relname = c.table_name
         and tg.tgname = 'set_account_id'
     )),
  0,
  'Trigger set_account_id en todas las tablas tenant (salvo profiles)'
);

-- 5. Los catálogos globales conservan RLS activada (con su propia policy base/propios)
select is(
  (select count(*)::int
   from pg_class rel
   join pg_namespace n on n.oid = rel.relnamespace and n.nspname = 'public'
   where rel.relname in ('exercises', 'foods')
     and rel.relrowsecurity = false),
  0,
  'RLS activada en los catálogos globales'
);

select * from finish();
rollback;
