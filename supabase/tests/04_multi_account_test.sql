-- Resolución de tenant robusta — 20260803020000_multi_account.sql
--
-- Desde 20261213160503_seguridad_fase_1.sql solo se enlaza con el email verificado, así
-- que los usuarios de los tests 1 y 2 se crean ya verificados (como los crea el OTP).
--
-- Los tests 1 y 2 reproducen un bug que estaba VIVO en producción: con dos fichas del
-- mismo email, `handle_new_user` sellaba user_id en ambas, violaba el UNIQUE de
-- clients.user_id y tumbaba el alta entera del usuario. Basta un duplicado dentro del
-- mismo negocio (un error de datos) para dejar a alguien sin poder entrar en la app.
--
-- El test 6 es el de seguridad: la preferencia de account vive en el metadata del propio
-- usuario, o sea que es manipulable. Si se aceptara sin comprobar pertenencia, cualquiera
-- entraría en el tenant de otro escribiendo un uuid.

begin;
select plan(11);

-- Fixtures ---------------------------------------------------------------------
set local session_replication_role = 'replica';

insert into public.accounts (id, name, slug) values
  ('a1000000-0000-0000-0000-000000000001', 'Negocio A', 'multia'),
  ('b2000000-0000-0000-0000-000000000002', 'Negocio B', 'multib'),
  ('c3000000-0000-0000-0000-000000000003', 'Ajeno',     'multic');

-- (1) dos fichas del MISMO email en el MISMO negocio: duplicado de datos
insert into public.clients (id, account_id, full_name, email, created_at) values
  ('11110000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001',
   'Dup 1', 'duplicado@test', now() - interval '2 day'),
  ('11110000-0000-0000-0000-00000000000b', 'a1000000-0000-0000-0000-000000000001',
   'Dup 2', 'duplicado@test', now() - interval '1 day');

-- (2) mismo email en DOS negocios distintos
insert into public.clients (id, account_id, full_name, email, created_at) values
  ('22220000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001',
   'Cruz A', 'cruzado@test', now() - interval '2 day'),
  ('22220000-0000-0000-0000-00000000000b', 'b2000000-0000-0000-0000-000000000002',
   'Cruz B', 'cruzado@test', now() - interval '1 day');

-- (3) staff de B y cliente de A: el único multi-cuenta posible con el UNIQUE puesto
insert into auth.users (id, email) values
  ('d2000000-0000-0000-0000-00000000000b', 'staffycliente@test'),
  ('d3000000-0000-0000-0000-00000000000c', 'huerfano@test');
insert into public.profiles (id, full_name, role, account_id) values
  ('d2000000-0000-0000-0000-00000000000b', 'U2 staff', 'coach', 'b2000000-0000-0000-0000-000000000002');
insert into public.clients (id, account_id, full_name, email, user_id) values
  ('33330000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001',
   'U2 cliente', 'staffycliente@test', 'd2000000-0000-0000-0000-00000000000b');

-- (4) perfil huérfano (lo que crea handle_new_user a quien entra sin ficha) + ficha
--     creada después: el caso que antes quedaba bloqueado para siempre
insert into public.profiles (id, full_name, role, account_id) values
  ('d3000000-0000-0000-0000-00000000000c', 'U3 huerfano', 'coach', null);
insert into public.clients (id, account_id, full_name, email) values
  ('44440000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001',
   'U3 ficha', 'huerfano@test');

set local session_replication_role = 'origin';

-- 1. EL BUG: duplicado en el mismo negocio no debe impedir el registro ------------
select lives_ok(
  $$ insert into auth.users (id, email, email_confirmed_at)
     values ('e1000000-0000-0000-0000-00000000000a', 'duplicado@test', now()) $$,
  'con dos fichas del mismo email, el alta del usuario NO revienta');

select is(
  (select count(*)::int from public.clients
    where user_id = 'e1000000-0000-0000-0000-00000000000a'),
  1, 'se engancha exactamente UNA ficha, no las dos');

select is(
  (select id from public.clients where user_id = 'e1000000-0000-0000-0000-00000000000a'),
  '11110000-0000-0000-0000-00000000000a'::uuid,
  'engancha la ficha más antigua (determinista)');

-- 2. Mismo email en dos negocios: tampoco revienta --------------------------------
select lives_ok(
  $$ insert into auth.users (id, email, email_confirmed_at)
     values ('e2000000-0000-0000-0000-00000000000b', 'cruzado@test', now()) $$,
  'con el mismo email en dos negocios, el alta NO revienta');

select is(
  (select count(*)::int from public.clients
    where user_id = 'e2000000-0000-0000-0000-00000000000b'),
  1, 'con el email en dos negocios, se engancha una sola ficha');

-- 3. Staff gana a cliente ----------------------------------------------------------
select is(public.active_account_for_user('d2000000-0000-0000-0000-00000000000b'),
  'b2000000-0000-0000-0000-000000000002'::uuid,
  'si es staff de uno y cliente de otro, manda el de staff');

-- 4. Preferencia válida: se respeta ------------------------------------------------
update auth.users set raw_user_meta_data = '{"active_account_id":"a1000000-0000-0000-0000-000000000001"}'::jsonb
 where id = 'd2000000-0000-0000-0000-00000000000b';
select is(public.active_account_for_user('d2000000-0000-0000-0000-00000000000b'),
  'a1000000-0000-0000-0000-000000000001'::uuid,
  'una preferencia válida se respeta');

-- 5. Preferencia con basura: no revienta (si reventara, tumbaría el login) ----------
update auth.users set raw_user_meta_data = '{"active_account_id":"no-soy-un-uuid"}'::jsonb
 where id = 'd2000000-0000-0000-0000-00000000000b';
select is(public.active_account_for_user('d2000000-0000-0000-0000-00000000000b'),
  'b2000000-0000-0000-0000-000000000002'::uuid,
  'una preferencia con formato inválido se ignora sin lanzar error');

-- 6. SEGURIDAD: preferencia a un account AJENO se ignora ---------------------------
update auth.users set raw_user_meta_data = '{"active_account_id":"c3000000-0000-0000-0000-000000000003"}'::jsonb
 where id = 'd2000000-0000-0000-0000-00000000000b';
select is(public.active_account_for_user('d2000000-0000-0000-0000-00000000000b'),
  'b2000000-0000-0000-0000-000000000002'::uuid,
  'SEGURIDAD: una preferencia a un account ajeno NO da acceso');

-- 7. my_accounts() lista los dos negocios del staff+cliente -------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"d2000000-0000-0000-0000-00000000000b","account_id":"b2000000-0000-0000-0000-000000000002","role":"authenticated"}';

select is(jsonb_array_length(public.my_accounts()), 2,
  'my_accounts() devuelve los dos negocios (staff de uno, cliente de otro)');

-- 8. set_active_account a un account ajeno: rechazado ------------------------------
select throws_ok(
  $$ select public.set_active_account('c3000000-0000-0000-0000-000000000003') $$,
  '42501', null,
  'set_active_account rechaza un negocio al que no perteneces');

select * from finish();
rollback;
