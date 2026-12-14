-- Seguridad, fase 1 — 20261213160503_seguridad_fase_1.sql (docs/AUDITORIA-2026-12-13.md)
--
-- Cada test reproduce un hallazgo de la auditoría: si alguien deshace el arreglo, CI
-- se pone rojo. Los 5 primeros son estructurales: cubren también las funciones y
-- policies que se creen a partir de ahora, que es por donde se coló lo de antes.

begin;
select plan(20);

-- Estructura -------------------------------------------------------------------------

-- 1. N1/N3: el EXECUTE por defecto a PUBLIC dejaba a anon llamar a provision_account,
--    evaluate_client_risk, profile_id_by_email…
select is(
  (select count(*)::int
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and not exists (select 1 from pg_depend d
                       where d.classid = 'pg_proc'::regclass and d.objid = p.oid
                         and d.deptype = 'e')
      and (p.proacl is null
           or exists (select 1 from aclexplode(p.proacl) a
                       where a.grantee = 0 and a.privilege_type = 'EXECUTE'))),
  0,
  'Ninguna función security definer de public es ejecutable por PUBLIC');

-- 2. anon solo llega a lo público por diseño (landing, reserva y marca sin sesión).
--    Si añades una función para anon a propósito, añádela aquí.
select is(
  array(select distinct p.proname::text
          from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public'
           and p.prosecdef
           and not exists (select 1 from pg_depend d
                            where d.classid = 'pg_proc'::regclass and d.objid = p.oid
                              and d.deptype = 'e')
           and has_function_privilege('anon', p.oid, 'execute')
         order by 1),
  array['account_by_host', 'appointment_public', 'available_slots',
        'branding_by_host', 'branding_for_account', 'landing_by_host']::text[],
  'anon solo ejecuta las funciones security definer públicas por diseño');

-- 3. Las internas tampoco son de authenticated
select ok(
  not has_function_privilege('authenticated', 'public.provision_account(text,text,text,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.evaluate_client_risk()', 'execute')
  and not has_function_privilege('authenticated', 'public.profile_id_by_email(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.evaluate_achievements()', 'execute'),
  'provision_account, evaluate_client_risk, profile_id_by_email y evaluate_achievements: solo service_role');

-- 4. N2: el admin de un tenant no escribe en accounts (dominio, estado, borrado)
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'accounts' and cmd <> 'SELECT'),
  0, 'accounts no tiene policies de escritura');

-- 5. N6: role_tabs es global; nadie la escribe por la API
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'role_tabs' and cmd <> 'SELECT'),
  0, 'role_tabs no tiene policies de escritura');

-- Fixtures ---------------------------------------------------------------------------
set local session_replication_role = 'replica';

insert into public.accounts (id, name, slug) values
  ('f1000000-0000-0000-0000-000000000001', 'Fase A', 'fasea'),
  ('f2000000-0000-0000-0000-000000000002', 'Fase B', 'faseb');

insert into auth.users (id, email) values
  ('fa000000-0000-0000-0000-00000000000a', 'admina@fase.test'),
  ('fb000000-0000-0000-0000-00000000000b', 'staffb@fase.test'),
  ('fd000000-0000-0000-0000-00000000000d', 'coacha@fase.test');

insert into public.profiles (id, full_name, role, account_id) values
  ('fa000000-0000-0000-0000-00000000000a', 'Admin A', 'admin', 'f1000000-0000-0000-0000-000000000001'),
  ('fb000000-0000-0000-0000-00000000000b', 'Staff B', 'coach', 'f2000000-0000-0000-0000-000000000002'),
  ('fd000000-0000-0000-0000-00000000000d', 'Coach A', 'coach', 'f1000000-0000-0000-0000-000000000001');

insert into public.clients (id, account_id, full_name, email, user_id, coach_id) values
  -- Staff B es además cliente de A
  ('fc000000-0000-0000-0000-0000000000a1', 'f1000000-0000-0000-0000-000000000001',
   'Staff B como cliente', 'staffb@fase.test', 'fb000000-0000-0000-0000-00000000000b',
   'fd000000-0000-0000-0000-00000000000d'),
  -- cliente de B, objetivo de la reserva cruzada
  ('fc000000-0000-0000-0000-0000000000b1', 'f2000000-0000-0000-0000-000000000002',
   'Cliente de B', 'clienteb@fase.test', null, null),
  -- fichas sin enlazar para los tests de alta
  ('fc000000-0000-0000-0000-0000000000a2', 'f1000000-0000-0000-0000-000000000001',
   'Entra por OTP', 'otp@fase.test', null, null),
  ('fc000000-0000-0000-0000-0000000000a3', 'f1000000-0000-0000-0000-000000000001',
   'Alguien con contraseña', 'conpass@fase.test', null, null);

insert into public.account_invites (account_id, email, role) values
  ('f1000000-0000-0000-0000-000000000001', 'invitado@fase.test', 'coach');

insert into public.payments (account_id, client_id, program, amount, status, paid_at) values
  ('f1000000-0000-0000-0000-000000000001', 'fc000000-0000-0000-0000-0000000000a1',
   'Programa', 100, 'pagado', now());

insert into public.group_sessions (id, account_id, title, coach_id, starts_at) values
  ('f9000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001',
   'Sesión A', 'fd000000-0000-0000-0000-00000000000d', now() + interval '2 day');

-- Staff B (como cliente de A) ya agotó la cuota de IA de cliente
insert into public.ai_usage (account_id, user_id, kind)
select 'f1000000-0000-0000-0000-000000000001', 'fb000000-0000-0000-0000-00000000000b', 'test'
  from generate_series(1, 10);

set local session_replication_role = 'origin';

-- Alta de usuarios (N4): nada se enlaza sin email verificado ----------------------------

-- 6. signUp sin verificar con el email de una ficha: no se la queda
insert into auth.users (id, email, encrypted_password)
values ('e5000000-0000-0000-0000-000000000001', 'otp@fase.test', '');
select is(
  (select user_id from public.clients where id = 'fc000000-0000-0000-0000-0000000000a2'),
  null, 'un usuario sin email verificado NO se enlaza a la ficha');

-- 7. al verificar (OTP, sin contraseña) sí se enlaza, y el perfil huérfano desaparece
update auth.users set email_confirmed_at = now()
 where id = 'e5000000-0000-0000-0000-000000000001';
select is(
  (select user_id from public.clients where id = 'fc000000-0000-0000-0000-0000000000a2'),
  'e5000000-0000-0000-0000-000000000001'::uuid,
  'al verificar el email por OTP, la ficha se enlaza');
select is(
  (select count(*)::int from public.profiles where id = 'e5000000-0000-0000-0000-000000000001'),
  0, 'y no le queda perfil huérfano');

-- 8. con contraseña no se enlaza nunca (aunque esté verificado): es el ataque
insert into auth.users (id, email, encrypted_password, email_confirmed_at)
values ('e5000000-0000-0000-0000-000000000002', 'conpass@fase.test', 'x', now());
select is(
  (select user_id from public.clients where id = 'fc000000-0000-0000-0000-0000000000a3'),
  null, 'un usuario con contraseña NO se enlaza a una ficha de cliente');

-- 9. invitación de staff: sin verificar, perfil huérfano…
insert into auth.users (id, email)
values ('e5000000-0000-0000-0000-000000000003', 'invitado@fase.test');
select is(
  (select account_id from public.profiles where id = 'e5000000-0000-0000-0000-000000000003'),
  null, 'una invitación no se acepta sin email verificado');

-- 10. …y al verificar, la acepta
update auth.users set email_confirmed_at = now()
 where id = 'e5000000-0000-0000-0000-000000000003';
select is(
  (select account_id from public.profiles where id = 'e5000000-0000-0000-0000-000000000003'),
  'f1000000-0000-0000-0000-000000000001'::uuid,
  'al verificar el email, la invitación se acepta');

-- Contexto: Staff B con A activo (donde es cliente) --------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"fb000000-0000-0000-0000-00000000000b","account_id":"f1000000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 11. §3: el rol de B no viaja a A
select is(public.my_role(), null, 'staff de B con A activo: my_role() es NULL en A');

-- 12. §2: un rol NULL ya no pasa las guardas de admin
select is(public.finance_summary(current_date - 30, current_date), null,
  'finance_summary no devuelve nada a un cliente');

select throws_ok(
  $$ select public.register_vacation('fd000000-0000-0000-0000-00000000000d', current_date, current_date + 7) $$,
  'P0001', 'No autorizado',
  'register_vacation rechaza a un cliente');

-- 13. N15: un cliente no ve las ventas del staff
select is(
  public.member_sales('fd000000-0000-0000-0000-00000000000d',
                      extract(year from now())::int, extract(month from now())::int),
  0::numeric, 'member_sales devuelve 0 a un cliente');

-- 14. N8: cuota de IA agotada
select is(public.consume_ai_quota('test'), false,
  'consume_ai_quota rechaza a quien ya agotó su cuota');

-- Contexto: Staff B con B activo -------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"fb000000-0000-0000-0000-00000000000b","account_id":"f2000000-0000-0000-0000-000000000002","role":"authenticated"}';

select is(public.my_role(), 'coach'::public.app_role,
  'el mismo usuario con B activo sí es coach en B');

-- Contexto: Coach A ------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"fd000000-0000-0000-0000-00000000000d","account_id":"f1000000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 15. N9: reservar en su sesión a un cliente de OTRO negocio
select throws_ok(
  $$ select public.book_group_session('f9000000-0000-0000-0000-000000000001',
                                      'fc000000-0000-0000-0000-0000000000b1') $$,
  'P0001', 'No autorizado',
  'book_group_session no deja reservar a un cliente de otro negocio');

-- Contexto: Admin A ------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"fa000000-0000-0000-0000-00000000000a","account_id":"f1000000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 16. el admin sí ve las ventas del coach
select is(
  public.member_sales('fd000000-0000-0000-0000-00000000000d',
                      extract(year from now())::int, extract(month from now())::int),
  100::numeric, 'member_sales sí responde al admin');

-- 17. N5: created_at lo pone el servidor, no la API
insert into public.clients (id, full_name, email, created_at)
values ('fc000000-0000-0000-0000-0000000000a9', 'Colado', 'colado@fase.test', '2000-01-01');
select is(
  (select created_at from public.clients where id = 'fc000000-0000-0000-0000-0000000000a9'),
  now(), 'un created_at enviado por la API se ignora');

select * from finish();
rollback;
