-- Seguridad, fase 2 — 20261213175505_referidos_por_negocio.sql
--
-- handle_client_referral() avisaba a los admins de TODOS los negocios y, sin sesión
-- (webhook de Stripe), no podía sellar account_id y tumbaba la conversión del lead.

begin;
select plan(6);

set local session_replication_role = 'replica';

insert into public.accounts (id, name, slug) values
  ('e1000000-0000-0000-0000-000000000001', 'Ref A', 'refa'),
  ('e2000000-0000-0000-0000-000000000002', 'Ref B', 'refb');

insert into auth.users (id, email) values
  ('ea000000-0000-0000-0000-00000000000a', 'admina@ref.test'),
  ('eb000000-0000-0000-0000-00000000000b', 'adminb@ref.test'),
  ('ed000000-0000-0000-0000-00000000000d', 'coacha@ref.test');

insert into public.profiles (id, full_name, role, account_id) values
  ('ea000000-0000-0000-0000-00000000000a', 'Admin A', 'admin', 'e1000000-0000-0000-0000-000000000001'),
  ('eb000000-0000-0000-0000-00000000000b', 'Admin B', 'admin', 'e2000000-0000-0000-0000-000000000002'),
  ('ed000000-0000-0000-0000-00000000000d', 'Coach A', 'coach', 'e1000000-0000-0000-0000-000000000001');

-- quien refiere: un cliente de A (con coach) y otro de B
insert into public.clients (id, account_id, full_name, email, coach_id) values
  ('ec000000-0000-0000-0000-0000000000a1', 'e1000000-0000-0000-0000-000000000001',
   'Refiere A', 'refa@ref.test', 'ed000000-0000-0000-0000-00000000000d'),
  ('ec000000-0000-0000-0000-0000000000b1', 'e2000000-0000-0000-0000-000000000002',
   'Refiere B', 'refb@ref.test', null);

insert into public.leads (id, account_id, full_name, email, referred_by) values
  ('e7000000-0000-0000-0000-0000000000a1', 'e1000000-0000-0000-0000-000000000001',
   'Lead referido', 'lead@ref.test', 'ec000000-0000-0000-0000-0000000000a1'),
  -- lead de A que apunta a un cliente de B (referred_by manipulado)
  ('e7000000-0000-0000-0000-0000000000a2', 'e1000000-0000-0000-0000-000000000001',
   'Lead cruzado', 'cruzado@ref.test', 'ec000000-0000-0000-0000-0000000000b1');

set local session_replication_role = 'origin';

-- Conversión como la hace el webhook: service role, sin JWT, account_id explícito
insert into public.clients (id, account_id, full_name, email, lead_id) values
  ('ec000000-0000-0000-0000-0000000000a2', 'e1000000-0000-0000-0000-000000000001',
   'Nuevo referido', 'lead@ref.test', 'e7000000-0000-0000-0000-0000000000a1');

-- 1. sin sesión la conversión ya no falla y el referido queda anotado
select is(
  (select referred_by from public.clients where id = 'ec000000-0000-0000-0000-0000000000a2'),
  'ec000000-0000-0000-0000-0000000000a1'::uuid,
  'Un lead referido se convierte sin sesión y guarda quién lo refirió');

-- 2. los avisos van al admin y al coach del referidor, dentro de A
select is(
  array(select user_id::text from public.notifications
         where title like 'Nuevo cliente referido%' order by user_id),
  array['ea000000-0000-0000-0000-00000000000a', 'ed000000-0000-0000-0000-00000000000d'],
  'Avisan al admin de A y al coach del referidor');

-- 3. el admin de otro negocio no recibe nada
select is(
  (select count(*)::int from public.notifications
    where user_id = 'eb000000-0000-0000-0000-00000000000b'),
  0, 'El admin de B no recibe el aviso de un referido de A');

-- 4. y todos los avisos llevan el negocio del cliente
select is(
  (select count(*)::int from public.notifications
    where title like 'Nuevo cliente referido%'
      and account_id is distinct from 'e1000000-0000-0000-0000-000000000001'),
  0, 'Los avisos se sellan con el negocio del cliente');

-- 5-6. un referidor de otro negocio no cuenta (ni su nombre sale en el aviso)
insert into public.clients (id, account_id, full_name, email, lead_id) values
  ('ec000000-0000-0000-0000-0000000000a3', 'e1000000-0000-0000-0000-000000000001',
   'Nuevo cruzado', 'cruzado@ref.test', 'e7000000-0000-0000-0000-0000000000a2');

select is(
  (select referred_by from public.clients where id = 'ec000000-0000-0000-0000-0000000000a3'),
  null::uuid,
  'Un referidor de otro negocio no se anota');

select is(
  (select count(*)::int from public.notifications where body like '%Refiere B%'),
  0, 'El nombre de un cliente de otro negocio no aparece en ningún aviso');

select * from finish();
rollback;
