-- Branding sin Host (app nativa) — 20260803010000_branding_sin_host.sql
-- Cubre la cadena de fallbacks (landing_config.data.brand -> accounts -> literales) y las
-- dos vías de resolución del account en my_branding(): el claim del JWT y, si falta, la
-- ficha de cliente. Esa segunda vía es la que salva a un cliente cuyo token todavía no
-- lleva el claim porque su ficha se enlazó después de emitirlo.

begin;
select plan(10);

-- Fixtures ---------------------------------------------------------------------
set local session_replication_role = 'replica';

insert into public.accounts (id, name, slug, logo_url, primary_color) values
  ('aa000000-0000-0000-0000-000000000001', 'Tenant A', 'branda',  null,                  null),
  ('bb000000-0000-0000-0000-000000000002', 'Tenant B', 'brandb', 'https://b/acc.png', '#00ff00');

-- A tiene marca propia en landing_config; B no (data vacío)
insert into public.landing_config (account_id, data) values
  ('aa000000-0000-0000-0000-000000000001',
   '{"brand":{"name":"Marca A","logo":"https://a/brand.png"}}'::jsonb),
  ('bb000000-0000-0000-0000-000000000002', '{}'::jsonb);

-- cliente de A, para probar la resolución por ficha (sin claim en el JWT)
insert into public.clients (id, account_id, full_name, email, user_id) values
  ('cc000000-0000-0000-0000-00000000000a', 'aa000000-0000-0000-0000-000000000001',
   'Cliente A', 'branda@test', 'dd000000-0000-0000-0000-00000000000a');

set local session_replication_role = 'origin';

-- 1-3: landing_config.data.brand gana a accounts ---------------------------------
select is(public.branding_for_account('aa000000-0000-0000-0000-000000000001') ->> 'name',
  'Marca A', 'brand.name gana a accounts.name');

select is(public.branding_for_account('aa000000-0000-0000-0000-000000000001') ->> 'logo',
  'https://a/brand.png', 'brand.logo gana a accounts.logo_url');

select is(public.branding_for_account('aa000000-0000-0000-0000-000000000001') ->> 'color',
  '#326cf5', 'sin primary_color, el color cae al literal por defecto');

-- 4-6: sin brand, cae a las columnas de accounts ---------------------------------
select is(public.branding_for_account('bb000000-0000-0000-0000-000000000002') ->> 'name',
  'Tenant B', 'sin brand.name, usa accounts.name');

select is(public.branding_for_account('bb000000-0000-0000-0000-000000000002') ->> 'logo',
  'https://b/acc.png', 'sin brand.logo, usa accounts.logo_url');

select is(public.branding_for_account('bb000000-0000-0000-0000-000000000002') ->> 'color',
  '#00ff00', 'usa accounts.primary_color cuando existe');

-- 7-8: casos nulos ----------------------------------------------------------------
select ok(public.branding_for_account('00000000-0000-0000-0000-000000000000') is null,
  'account inexistente devuelve null');

select ok(public.branding_by_host('nosoyunhost.enuno.app') is null,
  'host sin account devuelve null');

-- 9: my_branding() resolviendo por el claim del JWT (caso normal en la app nativa) --
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"dd000000-0000-0000-0000-00000000000a","account_id":"aa000000-0000-0000-0000-000000000001","role":"authenticated"}';

select is(public.my_branding() ->> 'name', 'Marca A',
  'my_branding() resuelve la marca desde el claim del JWT');

-- 10: my_branding() sin claim, cayendo a la ficha de cliente ----------------------
set local request.jwt.claims to
  '{"sub":"dd000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select is(public.my_branding() ->> 'name', 'Marca A',
  'my_branding() cae a clients.account_id cuando el JWT no trae claim');

select * from finish();
rollback;
