-- Aislamiento funcional entre dos tenants (A y B).
-- Fixtures como postgres con session_replication_role=replica (sin triggers/FK ni
-- handle_new_user); luego se simula cada usuario con role authenticated + claims JWT.

begin;
select plan(6);

-- Fixtures ---------------------------------------------------------------------
set local session_replication_role = 'replica';

insert into public.accounts (id, name, slug) values
  ('11111111-1111-1111-1111-111111111111', 'Tenant A', 'a'),
  ('22222222-2222-2222-2222-222222222222', 'Tenant B', 'b');

insert into public.profiles (id, full_name, role, account_id) values
  ('aaaa0000-0000-0000-0000-000000000001', 'Admin A', 'admin', '11111111-1111-1111-1111-111111111111'),
  ('bbbb0000-0000-0000-0000-000000000001', 'Admin B', 'admin', '22222222-2222-2222-2222-222222222222');

insert into public.clients (id, account_id, full_name, email, user_id) values
  ('cccc0000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 'Cliente A', 'ca@test', 'aaaa0000-0000-0000-0000-000000000002'),
  ('cccc0000-0000-0000-0000-00000000000b', '22222222-2222-2222-2222-222222222222', 'Cliente B', 'cb@test', null);

insert into public.client_sessions (client_id, account_id, date, title) values
  ('cccc0000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', current_date, 'Sesión A'),
  ('cccc0000-0000-0000-0000-00000000000b', '22222222-2222-2222-2222-222222222222', current_date, 'Sesión B');

set local session_replication_role = 'origin';

-- Contexto: Admin A ------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"aaaa0000-0000-0000-0000-000000000001","account_id":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select is(
  (select count(*)::int from public.clients where account_id = '22222222-2222-2222-2222-222222222222'),
  0, 'Admin A no ve clientes del tenant B');

select is(
  (select count(*)::int from public.clients),
  1, 'Admin A solo ve su propio tenant');

-- insert cross-tenant: intentar escribir con account_id de B → violación RLS
select throws_ok(
  $$ insert into public.expenses (account_id, concept, amount)
     values ('22222222-2222-2222-2222-222222222222', 'fuga', 1) $$,
  '42501',
  null,
  'Insert cross-tenant bloqueado por la policy restrictive');

-- auto-stamp: insert sin account_id se etiqueta al tenant del actor (A)
insert into public.expenses (concept, amount) values ('propio', 2);
select is(
  (select count(*)::int from public.expenses
   where account_id = '11111111-1111-1111-1111-111111111111' and concept = 'propio'),
  1, 'Insert sin account_id se auto-estampa al tenant del actor');

-- update cross-tenant: no alcanza filas de otro tenant
with upd as (
  update public.clients set notes = 'x'
  where id = 'cccc0000-0000-0000-0000-00000000000b' returning 1
)
select is((select count(*)::int from upd), 0,
  'Update cross-tenant no afecta filas del tenant B');

-- Contexto: Cliente A ----------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"aaaa0000-0000-0000-0000-000000000002","account_id":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select is(
  (select count(*)::int from public.client_sessions),
  1, 'Cliente A solo ve sus propias sesiones');

select * from finish();
rollback;
