-- Provisioning: provision_account crea el account + siembra sus settings + invita al admin.
-- Y verifica que los catálogos globales (achievement_defs) conservan sus filas base (null).

begin;
select plan(6);

select public.provision_account('Test Co', 'testco', 'admin@test.co');

select is(
  (select count(*)::int from public.accounts where slug = 'testco'),
  1, 'provision_account crea el account');

select is(
  (select count(*)::int from public.landing_config lc
   join public.accounts a on a.id = lc.account_id where a.slug = 'testco'),
  1, 'siembra landing_config del account');

select is(
  (select count(*)::int from public.booking_settings bs
   join public.accounts a on a.id = bs.account_id where a.slug = 'testco'),
  1, 'siembra booking_settings del account');

select is(
  (select count(*)::int from public.account_secrets s
   join public.accounts a on a.id = s.account_id where a.slug = 'testco'),
  1, 'crea fila de account_secrets');

select is(
  (select count(*)::int from public.account_invites i
   join public.accounts a on a.id = i.account_id
   where a.slug = 'testco' and i.role = 'admin'),
  1, 'deja invitación del primer admin');

select is(
  (select count(*)::int from public.achievement_defs where account_id is null),
  9, 'achievement_defs globales (base compartida) presentes');

select * from finish();
rollback;
