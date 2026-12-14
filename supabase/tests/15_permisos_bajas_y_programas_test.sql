-- Bajas de staff en las reservas y sesiones de programa de otro negocio —
-- 20261214135108_permisos_bajas_y_programas.sql
--
-- Reservas: Iñaki es el coach responsable de una clase de grupo. Dado de baja, no puede
-- cancelar sus reservas ni la clase, ni editarla o borrarla, ni ver quién va. Reactivado,
-- vuelve a poder hacerlo todo. De paso se comprueba que lo que ya funcionaba sigue igual:
-- Ana cancela la reserva de un cliente suyo, pero no la clase de otro coach; el cliente
-- no cancela la clase.
--
-- program_sessions: una sesión de programa solo puede apuntar a un programa del negocio
-- activo, al crearla y al moverla.
--
-- Negocios: A = e5a…01, B = e5b…02.
-- Gente de A: admin (…a1), Ana coach activa (…a2), Iñaki coach DADO DE BAJA (…a3),
--             cliente C1 de Ana con usuario (…c1); C2 y C3 de Ana, sin usuario.
-- Clase GS1 de Iñaki, con 2 plazas: reservas B1 (C1) y B2 (C2), y C3 en lista de espera.
-- Programas: PA de A, con la sesión PSA1; PB de B.

begin;
select plan(26);

-- Datos -------------------------------------------------------------------------------

set local session_replication_role = 'replica';

insert into public.accounts (id, name, slug) values
  ('e5a00000-0000-0000-0000-000000000001', 'Bajas A', 'bajasa'),
  ('e5b00000-0000-0000-0000-000000000002', 'Bajas B', 'bajasb');

insert into auth.users (id, email) values
  ('e5000000-0000-0000-0000-0000000000a1', 'admin@bajas.test'),
  ('e5000000-0000-0000-0000-0000000000a2', 'ana@bajas.test'),
  ('e5000000-0000-0000-0000-0000000000a3', 'inaki@bajas.test'),
  ('e5000000-0000-0000-0000-0000000000c1', 'cliente1@bajas.test');

insert into public.profiles (id, full_name, role, account_id, active) values
  ('e5000000-0000-0000-0000-0000000000a1', 'Admin A', 'admin', 'e5a00000-0000-0000-0000-000000000001', true),
  ('e5000000-0000-0000-0000-0000000000a2', 'Ana', 'coach', 'e5a00000-0000-0000-0000-000000000001', true),
  ('e5000000-0000-0000-0000-0000000000a3', 'Iñaki', 'coach', 'e5a00000-0000-0000-0000-000000000001', false);

insert into public.clients (id, account_id, full_name, email, user_id, coach_id, status) values
  ('e5e00000-0000-0000-0000-000000000001', 'e5a00000-0000-0000-0000-000000000001',
   'Cliente 1', 'cliente1@bajas.test', 'e5000000-0000-0000-0000-0000000000c1',
   'e5000000-0000-0000-0000-0000000000a2', 'activo'),
  ('e5e00000-0000-0000-0000-000000000002', 'e5a00000-0000-0000-0000-000000000001',
   'Cliente 2', 'cliente2@bajas.test', null, 'e5000000-0000-0000-0000-0000000000a2', 'activo'),
  ('e5e00000-0000-0000-0000-000000000003', 'e5a00000-0000-0000-0000-000000000001',
   'Cliente 3', 'cliente3@bajas.test', null, 'e5000000-0000-0000-0000-0000000000a2', 'activo');

insert into public.booking_settings (account_id) values ('e5a00000-0000-0000-0000-000000000001');
insert into public.group_sessions (id, account_id, title, coach_id, starts_at, capacity) values
  ('e5600000-0000-0000-0000-000000000001', 'e5a00000-0000-0000-0000-000000000001',
   'Funcional', 'e5000000-0000-0000-0000-0000000000a3', now() + interval '2 days', 2);
insert into public.session_bookings (id, account_id, session_id, client_id) values
  ('e5610000-0000-0000-0000-000000000001', 'e5a00000-0000-0000-0000-000000000001',
   'e5600000-0000-0000-0000-000000000001', 'e5e00000-0000-0000-0000-000000000001'),
  ('e5610000-0000-0000-0000-000000000002', 'e5a00000-0000-0000-0000-000000000001',
   'e5600000-0000-0000-0000-000000000001', 'e5e00000-0000-0000-0000-000000000002');
insert into public.session_waitlist (account_id, session_id, client_id) values
  ('e5a00000-0000-0000-0000-000000000001', 'e5600000-0000-0000-0000-000000000001',
   'e5e00000-0000-0000-0000-000000000003');

insert into public.programs (id, account_id, name, weeks) values
  ('e5f00000-0000-0000-0000-00000000000a', 'e5a00000-0000-0000-0000-000000000001', 'Programa A', 1),
  ('e5f00000-0000-0000-0000-00000000000b', 'e5b00000-0000-0000-0000-000000000002', 'Programa B', 1);
insert into public.program_sessions (id, account_id, program_id, week, weekday, title) values
  ('e5f10000-0000-0000-0000-000000000001', 'e5a00000-0000-0000-0000-000000000001',
   'e5f00000-0000-0000-0000-00000000000a', 1, 1, 'Lunes A');

set local session_replication_role = 'origin';

-- Estructura ----------------------------------------------------------------------------

-- 1-2. «responsable o admin»: la rama del coach exige rol (my_role() puede salir con o sin
--      «public.» según el search_path con el que se deparsea)
select ok(
  (select bool_and(coalesce(qual, '') ~ 'coach_id = \( SELECT auth\.uid\(\) AS uid\)\) AND \(\( SELECT (public\.)?my_role\(\) AS my_role\) IS NOT NULL\)')
     from pg_policies
    where schemaname = 'public' and tablename = 'group_sessions'
      and policyname in ('group_sessions: responsable o admin edita',
                         'group_sessions: responsable o admin borra')),
  'las policies «responsable o admin» de group_sessions exigen rol al coach');
select ok(
  (select bool_and(coalesce(with_check, '') ~ 'FROM (public\.)?programs p')
     from pg_policies
    where schemaname = 'public' and tablename = 'program_sessions'
      and policyname = 'program_sessions: coach y admin gestionan'),
  'el WITH CHECK de program_sessions mira el programa');

-- Iñaki, DADO DE BAJA ----------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"e5000000-0000-0000-0000-0000000000a3","account_id":"e5a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 3. punto de partida: sin rol
select is(public.my_role(), null, 'dado de baja: my_role() es NULL');

-- 4-5. lectura de reservas y lista de espera: la rama «coach de la clase» exige rol
select is((select count(*)::int from public.session_bookings), 0,
  'dado de baja: no ve las reservas de su clase');
select is((select count(*)::int from public.session_waitlist), 0,
  'ni la lista de espera');

-- 6-7. las RPC security definer
select throws_ok(
  $$ select public.cancel_group_booking('e5610000-0000-0000-0000-000000000001') $$,
  'P0001', 'No autorizado', 'dado de baja: NO cancela una reserva de su clase');
select throws_ok(
  $$ select public.cancel_group_session('e5600000-0000-0000-0000-000000000001') $$,
  'P0001', 'No autorizado', 'ni la clase');

-- 8-9. editar y borrar la clase: 0 filas
with u as (
  update public.group_sessions set title = 'Cambiada'
   where id = 'e5600000-0000-0000-0000-000000000001' returning 1)
select is((select count(*)::int from u), 0, 'dado de baja: no edita su clase');
with d as (
  delete from public.group_sessions
   where id = 'e5600000-0000-0000-0000-000000000001' returning 1)
select is((select count(*)::int from d), 0, 'ni la borra');

-- Se reactiva a Iñaki -------------------------------------------------------------------------
reset role;
update public.profiles set active = true where id = 'e5000000-0000-0000-0000-0000000000a3';
set local role authenticated;

-- 10-11. vuelve a ver quién va a su clase (C1 y C2 son de Ana: lo ve por ser el coach de la clase)
select is((select count(*)::int from public.session_bookings), 2,
  'reactivado: ve las dos reservas de su clase');
select is((select count(*)::int from public.session_waitlist), 1,
  'y la lista de espera');

-- Cliente C1 -------------------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"e5000000-0000-0000-0000-0000000000c1","account_id":"e5a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 12. un cliente no cancela la clase
select throws_ok(
  $$ select public.cancel_group_session('e5600000-0000-0000-0000-000000000001') $$,
  'P0001', 'No autorizado', 'el cliente NO cancela la clase');

-- Ana, coach activa pero no de esta clase -------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"e5000000-0000-0000-0000-0000000000a2","account_id":"e5a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 13. la clase no es suya y no es admin
select throws_ok(
  $$ select public.cancel_group_session('e5600000-0000-0000-0000-000000000001') $$,
  'P0001', 'No autorizado', 'Ana NO cancela la clase de otro coach');

-- 14-15. pero sí la reserva de C2, que es su cliente; y entra C3 desde la lista de espera
select lives_ok(
  $$ select public.cancel_group_booking('e5610000-0000-0000-0000-000000000002') $$,
  'Ana cancela la reserva de su cliente en la clase de otro');
select is(
  (select count(*)::int from public.session_bookings
    where client_id = 'e5e00000-0000-0000-0000-000000000003' and promoted_from_waitlist),
  1, 'y la plaza pasa a C3, que estaba en lista de espera');

-- program_sessions, como Ana ---------------------------------------------------------------------

-- 16-17. crear: con un programa de su negocio sí, con uno de B no
select lives_ok($$
  insert into public.program_sessions (program_id, week, weekday, title)
  values ('e5f00000-0000-0000-0000-00000000000a', 1, 2, 'Martes A')
$$, 'Ana crea una sesión en un programa de su negocio');
select throws_ok($$
  insert into public.program_sessions (program_id, week, weekday, title)
  values ('e5f00000-0000-0000-0000-00000000000b', 1, 2, 'Colada')
$$, '42501', null, 'Ana NO cuelga una sesión de un programa de otro negocio');

-- 18-19. editar: el título sí, moverla a un programa de B no
select lives_ok($$
  update public.program_sessions set title = 'Lunes A+'
   where id = 'e5f10000-0000-0000-0000-000000000001'
$$, 'Ana edita una sesión de su programa');
select throws_ok($$
  update public.program_sessions set program_id = 'e5f00000-0000-0000-0000-00000000000b'
   where id = 'e5f10000-0000-0000-0000-000000000001'
$$, '42501', null, 'Ana NO mueve una sesión a un programa de otro negocio');

-- Iñaki, activo ----------------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"e5000000-0000-0000-0000-0000000000a3","account_id":"e5a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 20-22. reactivado: cancela una reserva de su clase y la clase entera, y la edita
select lives_ok(
  $$ select public.cancel_group_booking('e5610000-0000-0000-0000-000000000001') $$,
  'reactivado: cancela una reserva de su clase');
with u as (
  update public.group_sessions set title = 'Funcional+'
   where id = 'e5600000-0000-0000-0000-000000000001' returning 1)
select is((select count(*)::int from u), 1, 'reactivado: edita su clase');
select lives_ok(
  $$ select public.cancel_group_session('e5600000-0000-0000-0000-000000000001') $$,
  'reactivado: cancela su clase');

-- Admin de A --------------------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"e5000000-0000-0000-0000-0000000000a1","account_id":"e5a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 23. tampoco el admin cuelga sesiones de un programa ajeno
select throws_ok($$
  insert into public.program_sessions (program_id, week, weekday, title)
  values ('e5f00000-0000-0000-0000-00000000000b', 1, 3, 'Colada')
$$, '42501', null, 'el admin NO cuelga una sesión de un programa de otro negocio');

-- Comprobaciones sin RLS -------------------------------------------------------------------
reset role;

-- 24-26. lo que quedó escrito
select is(
  (select status from public.session_bookings where id = 'e5610000-0000-0000-0000-000000000001'),
  'cancelada', 'B1 quedó cancelada (la canceló Iñaki ya activo)');
select ok(
  (select canceled_at is not null from public.group_sessions
    where id = 'e5600000-0000-0000-0000-000000000001'),
  'la clase quedó cancelada');
select is(
  (select count(*)::int from public.program_sessions
    where program_id = 'e5f00000-0000-0000-0000-00000000000b'),
  0, 'ninguna sesión colgada del programa de B');

select * from finish();
rollback;
