-- Asistencia a las clases de grupo con el coach dado de baja —
-- 20261214145938_asistencia_coach_activo.sql
--
-- Iñaki es el coach responsable de una clase. Dado de baja, no puede marcar la asistencia
-- de sus clientes, y con ello no gasta usos del bono. Reactivado, sí. Lo que ya
-- funcionaba sigue igual: Ana, coach del cliente, la cambia y devuelve el uso; el cliente
-- no puede; un estado que no existe se rechaza.
--
-- Negocio: A = e7a…01. Admin (…a1), Ana coach activa (…a2), Iñaki coach DADO DE BAJA (…a3),
-- cliente C1 de Ana, con usuario (…c1) y un bono de 5 usos.
-- Clase GS1 de Iñaki, con la reserva B1 de C1 pagada con ese bono.

begin;
select plan(10);

-- Datos -------------------------------------------------------------------------------

set local session_replication_role = 'replica';

insert into public.accounts (id, name, slug) values
  ('e7a00000-0000-0000-0000-000000000001', 'Asistencia A', 'asistenciaa');

insert into auth.users (id, email) values
  ('e7000000-0000-0000-0000-0000000000a1', 'admin@asistencia.test'),
  ('e7000000-0000-0000-0000-0000000000a2', 'ana@asistencia.test'),
  ('e7000000-0000-0000-0000-0000000000a3', 'inaki@asistencia.test'),
  ('e7000000-0000-0000-0000-0000000000c1', 'cliente1@asistencia.test');

insert into public.profiles (id, full_name, role, account_id, active) values
  ('e7000000-0000-0000-0000-0000000000a1', 'Admin A', 'admin', 'e7a00000-0000-0000-0000-000000000001', true),
  ('e7000000-0000-0000-0000-0000000000a2', 'Ana', 'coach', 'e7a00000-0000-0000-0000-000000000001', true),
  ('e7000000-0000-0000-0000-0000000000a3', 'Iñaki', 'coach', 'e7a00000-0000-0000-0000-000000000001', false);

insert into public.clients (id, account_id, full_name, email, user_id, coach_id, status) values
  ('e7e00000-0000-0000-0000-000000000001', 'e7a00000-0000-0000-0000-000000000001',
   'Cliente 1', 'cliente1@asistencia.test', 'e7000000-0000-0000-0000-0000000000c1',
   'e7000000-0000-0000-0000-0000000000a2', 'activo');

insert into public.session_packs (id, account_id, client_id, total_uses) values
  ('e7610000-0000-0000-0000-000000000001', 'e7a00000-0000-0000-0000-000000000001',
   'e7e00000-0000-0000-0000-000000000001', 5);

insert into public.group_sessions (id, account_id, title, coach_id, starts_at) values
  ('e7600000-0000-0000-0000-000000000001', 'e7a00000-0000-0000-0000-000000000001',
   'Funcional', 'e7000000-0000-0000-0000-0000000000a3', now() - interval '1 hour');
insert into public.session_bookings (id, account_id, session_id, client_id, pack_id) values
  ('e7620000-0000-0000-0000-000000000001', 'e7a00000-0000-0000-0000-000000000001',
   'e7600000-0000-0000-0000-000000000001', 'e7e00000-0000-0000-0000-000000000001',
   'e7610000-0000-0000-0000-000000000001');

set local session_replication_role = 'origin';

-- Iñaki, DADO DE BAJA ----------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"e7000000-0000-0000-0000-0000000000a3","account_id":"e7a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 1. no marca la asistencia en su clase
select throws_ok(
  $$ select public.set_booking_attendance('e7620000-0000-0000-0000-000000000001', 'asistio') $$,
  'P0001', 'No autorizado', 'dado de baja: NO marca la asistencia en su clase');

-- 2-3. y no ha cambiado nada
reset role;
select is(
  (select status from public.session_bookings where id = 'e7620000-0000-0000-0000-000000000001'),
  'reservada', 'la reserva sigue como estaba');
select is(
  (select count(*)::int from public.pack_uses where pack_id = 'e7610000-0000-0000-0000-000000000001'),
  0, 'y el bono no ha gastado ningún uso');

-- Se reactiva a Iñaki -------------------------------------------------------------------------
update public.profiles set active = true where id = 'e7000000-0000-0000-0000-0000000000a3';
set local role authenticated;

-- 4. ahora sí
select lives_ok(
  $$ select public.set_booking_attendance('e7620000-0000-0000-0000-000000000001', 'asistio') $$,
  'reactivado: marca la asistencia en su clase');

-- 5-6. la reserva queda como asistida y el bono gasta un uso
reset role;
select is(
  (select status from public.session_bookings where id = 'e7620000-0000-0000-0000-000000000001'),
  'asistio', 'la reserva queda como asistida');
select is(
  (select count(*)::int from public.pack_uses where pack_id = 'e7610000-0000-0000-0000-000000000001'),
  1, 'y el bono gasta un uso');

-- Ana, coach del cliente (no de la clase) -------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"e7000000-0000-0000-0000-0000000000a2","account_id":"e7a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 7. la cambia a «no vino»
select lives_ok(
  $$ select public.set_booking_attendance('e7620000-0000-0000-0000-000000000001', 'no_show') $$,
  'Ana, coach del cliente, cambia la asistencia en la clase de otro');

-- 8. y el uso se devuelve
reset role;
select is(
  (select count(*)::int from public.pack_uses where pack_id = 'e7610000-0000-0000-0000-000000000001'),
  0, 'el uso del bono se devuelve');

-- Cliente C1 ----------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"e7000000-0000-0000-0000-0000000000c1","account_id":"e7a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 9-10. el cliente no marca su asistencia, y un estado que no existe se rechaza
select throws_ok(
  $$ select public.set_booking_attendance('e7620000-0000-0000-0000-000000000001', 'asistio') $$,
  'P0001', 'No autorizado', 'el cliente NO marca su propia asistencia');
select throws_ok(
  $$ select public.set_booking_attendance('e7620000-0000-0000-0000-000000000001', 'bailando') $$,
  'P0001', 'Estado no válido', 'un estado que no existe se rechaza');

select * from finish();
rollback;
