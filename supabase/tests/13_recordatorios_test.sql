-- Recordatorios sin duplicados — 20261213220735_recordatorios_idempotentes.sql
-- (docs/AUDITORIA-2026-12-13.md A10)
--
-- La marca se reclama como la reclama el cron (src/app/api/cron/recordatorios): como
-- postgres/service role, sin sesión, con insert … on conflict do nothing returning. Lo que
-- devuelve el insert es a quién se puede mandar el correo; si alguien quita el índice único,
-- la segunda pasada vuelve a devolver filas y esto se pone rojo.

begin;
select plan(19);

-- Estructura y permisos ---------------------------------------------------------------

select has_table('public', 'reminder_sends', 'existe reminder_sends');

select col_not_null('public', 'reminder_sends', 'account_id',
  'reminder_sends.account_id es NOT NULL');

select is(
  (select permissive from pg_policies
    where schemaname = 'public' and tablename = 'reminder_sends'
      and policyname = 'tenant_isolation'),
  'RESTRICTIVE', 'reminder_sends tiene la policy restrictive tenant_isolation');

select ok(
  (select relrowsecurity from pg_class where oid = 'public.reminder_sends'::regclass),
  'reminder_sends tiene la RLS activada');

select has_trigger('public', 'reminder_sends', 'set_account_id',
  'reminder_sends tiene el trigger set_account_id');

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'reminder_sends'
      and permissive = 'PERMISSIVE'),
  0, 'reminder_sends no tiene policies permissive: desde la API no se ve ninguna fila');

select col_is_unique('public', 'reminder_sends', array['client_id', 'kind', 'day']::name[],
  'una marca por cliente, tipo y día');

select ok(
  not has_table_privilege('anon', 'public.reminder_sends', 'select')
  and not has_table_privilege('anon', 'public.reminder_sends', 'insert')
  and not has_table_privilege('authenticated', 'public.reminder_sends', 'select')
  and not has_table_privilege('authenticated', 'public.reminder_sends', 'insert')
  and not has_table_privilege('authenticated', 'public.reminder_sends', 'update')
  and not has_table_privilege('authenticated', 'public.reminder_sends', 'delete'),
  'ni anon ni authenticated leen ni escriben reminder_sends');

select ok(
  has_table_privilege('service_role', 'public.reminder_sends', 'select')
  and has_table_privilege('service_role', 'public.reminder_sends', 'insert')
  and has_table_privilege('service_role', 'public.reminder_sends', 'delete'),
  'el cron (service_role) reclama y deshace marcas');

-- Fixtures ---------------------------------------------------------------------------
set local session_replication_role = 'replica';

insert into public.accounts (id, name, slug) values
  ('d1300000-0000-0000-0000-00000000000a', 'Recordatorios A', 'recordatoriosa'),
  ('d1300000-0000-0000-0000-00000000000b', 'Recordatorios B', 'recordatoriosb');

insert into auth.users (id, email) values
  ('d13a0000-0000-0000-0000-000000000001', 'admina@recordatorios.test');

insert into public.profiles (id, full_name, role, account_id) values
  ('d13a0000-0000-0000-0000-000000000001', 'Admin A', 'admin',
   'd1300000-0000-0000-0000-00000000000a');

insert into public.clients (id, account_id, full_name, email) values
  ('d13c0000-0000-0000-0000-0000000000a1', 'd1300000-0000-0000-0000-00000000000a',
   'Cliente Uno', 'uno@recordatorios.test'),
  ('d13c0000-0000-0000-0000-0000000000a2', 'd1300000-0000-0000-0000-00000000000a',
   'Cliente Dos', 'dos@recordatorios.test'),
  ('d13c0000-0000-0000-0000-0000000000b1', 'd1300000-0000-0000-0000-00000000000b',
   'Cliente B', 'b@recordatorios.test');

set local session_replication_role = 'origin';

-- Reclamar la marca, como el cron ------------------------------------------------------

prepare reclamar_uno as
  insert into public.reminder_sends (account_id, client_id, kind, day)
  values ('d1300000-0000-0000-0000-00000000000a', 'd13c0000-0000-0000-0000-0000000000a1',
          'sesiones_del_dia', '2026-12-14')
  on conflict (client_id, kind, day) do nothing
  returning client_id;

prepare reclamar_lote as
  insert into public.reminder_sends (account_id, client_id, kind, day)
  values
    ('d1300000-0000-0000-0000-00000000000a', 'd13c0000-0000-0000-0000-0000000000a1',
     'sesiones_del_dia', '2026-12-14'),
    ('d1300000-0000-0000-0000-00000000000a', 'd13c0000-0000-0000-0000-0000000000a2',
     'sesiones_del_dia', '2026-12-14'),
    ('d1300000-0000-0000-0000-00000000000b', 'd13c0000-0000-0000-0000-0000000000b1',
     'sesiones_del_dia', '2026-12-14')
  on conflict (client_id, kind, day) do nothing
  returning client_id;

select results_eq('reclamar_uno',
  $$ values ('d13c0000-0000-0000-0000-0000000000a1'::uuid) $$,
  'la primera pasada del día reclama la marca del cliente: se le manda el correo');

select is_empty('reclamar_uno',
  'la segunda pasada del mismo día no reclama nada: el correo no se repite');

-- results_eq y no set_eq: set_eq necesita un SELECT y esto es un INSERT … RETURNING.
-- Las filas vuelven en el orden del VALUES, sin la que choca con la marca ya puesta.
select results_eq('reclamar_lote',
  $$ values ('d13c0000-0000-0000-0000-0000000000a2'::uuid),
            ('d13c0000-0000-0000-0000-0000000000b1'::uuid) $$,
  'en un lote solo vuelven los clientes sin marca, de cualquier negocio');

select results_eq(
  $$ insert into public.reminder_sends (account_id, client_id, kind, day)
     values ('d1300000-0000-0000-0000-00000000000a', 'd13c0000-0000-0000-0000-0000000000a1',
             'sesiones_del_dia', '2026-12-15')
     on conflict (client_id, kind, day) do nothing
     returning client_id $$,
  $$ values ('d13c0000-0000-0000-0000-0000000000a1'::uuid) $$,
  'al día siguiente la marca es otra: el recordatorio vuelve a salir');

-- Si el envío falla, el cron borra su marca y el siguiente pase la vuelve a reclamar
delete from public.reminder_sends
 where client_id = 'd13c0000-0000-0000-0000-0000000000a1' and day = '2026-12-14';

select results_eq('reclamar_uno',
  $$ values ('d13c0000-0000-0000-0000-0000000000a1'::uuid) $$,
  'tras deshacer la marca de un envío fallido, el siguiente pase la reclama otra vez');

select throws_ok(
  $$ insert into public.reminder_sends (account_id, client_id, kind, day)
     values ('d1300000-0000-0000-0000-00000000000a', 'd13c0000-0000-0000-0000-0000000000a1',
             'cualquier_cosa', '2026-12-14') $$,
  '23514', null,
  'un tipo de recordatorio desconocido no entra');

-- Sin sesión (service role) el trigger no tiene de dónde sacar el negocio: el cron tiene
-- que mandarlo, y si no lo manda falla en alto en vez de quedar una fila sin negocio
select throws_ok(
  $$ insert into public.reminder_sends (client_id, kind, day)
     values ('d13c0000-0000-0000-0000-0000000000a2', 'sesiones_del_dia', '2026-12-20') $$,
  '23502', null,
  'sin account_id explícito y sin sesión, el insert falla');

-- Borrar un cliente borra sus marcas
delete from public.clients where id = 'd13c0000-0000-0000-0000-0000000000b1';

select is(
  (select count(*)::int from public.reminder_sends
    where client_id = 'd13c0000-0000-0000-0000-0000000000b1'),
  0, 'al borrar el cliente se borran sus marcas');

-- Desde la API, ni el admin del negocio ------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"d13a0000-0000-0000-0000-000000000001","account_id":"d1300000-0000-0000-0000-00000000000a","role":"authenticated"}';

select throws_ok(
  $$ select count(*) from public.reminder_sends $$,
  '42501', null,
  'el admin no lee las marcas desde la API');

select throws_ok(
  $$ insert into public.reminder_sends (client_id, kind, day)
     values ('d13c0000-0000-0000-0000-0000000000a2', 'sesiones_del_dia', '2026-12-21') $$,
  '42501', null,
  'ni crea una para que a un cliente no le llegue el recordatorio');

reset role;

select * from finish();
rollback;
