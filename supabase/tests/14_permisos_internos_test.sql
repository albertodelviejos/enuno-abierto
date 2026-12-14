-- Quién ve qué dentro de un negocio — 20261214105227_permisos_internos.sql
--
-- Cada bloque entra con el JWT de un rol y comprueba lo que ve y lo que puede escribir:
--   client_internal: notas, anamnesis, semáforo y alertas, fuera del alcance del cliente;
--   el desvío: lo que se escriba en esas columnas de clients acaba en client_internal;
--   facturas solo para admin y comercial; ads_kpis solo para admin;
--   chat antiguo: canales de cliente solo para su coach y el admin.
--
-- Negocios: A = e4a…01, B = e4b…02.
-- Gente de A: admin (…a1), Ana coach de A1 (…a2), Bruno coach de A2 (…a3),
--             Carla comercial (…a4), cliente A1 (usuario …c1), cliente A2 (usuario …c2).
-- De B: ficha B1, sin usuario.

begin;
select plan(38);

-- Datos -------------------------------------------------------------------------------

set local session_replication_role = 'replica';

insert into public.accounts (id, name, slug) values
  ('e4a00000-0000-0000-0000-000000000001', 'Permisos A', 'permisosa'),
  ('e4b00000-0000-0000-0000-000000000002', 'Permisos B', 'permisosb');

insert into auth.users (id, email) values
  ('e4000000-0000-0000-0000-0000000000a1', 'admin@permisos.test'),
  ('e4000000-0000-0000-0000-0000000000a2', 'ana@permisos.test'),
  ('e4000000-0000-0000-0000-0000000000a3', 'bruno@permisos.test'),
  ('e4000000-0000-0000-0000-0000000000a4', 'carla@permisos.test'),
  ('e4000000-0000-0000-0000-0000000000c1', 'cliente1@permisos.test'),
  ('e4000000-0000-0000-0000-0000000000c2', 'cliente2@permisos.test');

insert into public.profiles (id, full_name, role, account_id, active) values
  ('e4000000-0000-0000-0000-0000000000a1', 'Admin A', 'admin', 'e4a00000-0000-0000-0000-000000000001', true),
  ('e4000000-0000-0000-0000-0000000000a2', 'Ana', 'coach', 'e4a00000-0000-0000-0000-000000000001', true),
  ('e4000000-0000-0000-0000-0000000000a3', 'Bruno', 'coach', 'e4a00000-0000-0000-0000-000000000001', true),
  ('e4000000-0000-0000-0000-0000000000a4', 'Carla', 'comercial', 'e4a00000-0000-0000-0000-000000000001', true);

-- una factura de A1, con el NIF del cliente
insert into public.invoices (id, account_id, year, seq, payment_id, client_id, concept, total) values
  ('e4910000-0000-0000-0000-000000000001', 'e4a00000-0000-0000-0000-000000000001',
   extract(year from current_date)::int, 1, 'e4900000-0000-0000-0000-000000000001',
   'e4e00000-0000-0000-0000-000000000001', 'Programa A', 100);

-- chat antiguo: un canal del equipo y el de cada cliente de A
insert into public.chat_messages (account_id, channel, author_id, body) values
  ('e4a00000-0000-0000-0000-000000000001', 'general', 'e4000000-0000-0000-0000-0000000000a1', 'hola equipo'),
  ('e4a00000-0000-0000-0000-000000000001', 'cliente:e4e00000-0000-0000-0000-000000000001',
   'e4000000-0000-0000-0000-0000000000a2', 'para A1'),
  ('e4a00000-0000-0000-0000-000000000001', 'cliente:e4e00000-0000-0000-0000-000000000002',
   'e4000000-0000-0000-0000-0000000000a3', 'para A2');

set local session_replication_role = 'origin';

-- Las fichas, con los triggers puestos y con los campos internos en el alta: como las
-- daría de alta la web vieja o un script de importación.
insert into public.clients (id, account_id, full_name, email, user_id, coach_id, status,
                            notes, anamnesis, commercial_flags, health_level,
                            health_override, health_override_reason) values
  ('e4e00000-0000-0000-0000-000000000001', 'e4a00000-0000-0000-0000-000000000001',
   'Cliente A1', 'cliente1@permisos.test', 'e4000000-0000-0000-0000-0000000000c1',
   'e4000000-0000-0000-0000-0000000000a2', 'activo',
   'nota A1', 'valoración A1', '{Impago}', 'rojo', 'rojo', 'lo dijo en la llamada'),
  ('e4e00000-0000-0000-0000-000000000002', 'e4a00000-0000-0000-0000-000000000001',
   'Cliente A2', 'cliente2@permisos.test', 'e4000000-0000-0000-0000-0000000000c2',
   'e4000000-0000-0000-0000-0000000000a3', 'activo',
   'nota A2', '', '{}', 'gris', null, ''),
  ('e4e00000-0000-0000-0000-000000000003', 'e4b00000-0000-0000-0000-000000000002',
   'Cliente B1', 'b1@permisos.test', null, null, 'activo',
   'nota B1', '', '{}', 'gris', null, '');

-- Estructura y permisos -------------------------------------------------------------------

-- 1-4
select ok(not has_table_privilege('anon', 'public.client_internal', 'select'),
  'anon no lee client_internal');
select ok(not has_table_privilege('authenticated', 'public.client_internal', 'insert')
          and not has_table_privilege('authenticated', 'public.client_internal', 'delete'),
  'authenticated no crea ni borra filas de client_internal: las gestiona la base');
select ok(has_column_privilege('authenticated', 'public.client_internal', 'notes', 'update')
          and not has_column_privilege('authenticated', 'public.client_internal', 'client_id', 'update')
          and not has_column_privilege('authenticated', 'public.client_internal', 'account_id', 'update'),
  'authenticated edita los campos, nunca a qué ficha o negocio pertenece la fila');
select is(
  (select count(*)::int from public.client_internal
    where client_id in ('e4e00000-0000-0000-0000-000000000001',
                        'e4e00000-0000-0000-0000-000000000002',
                        'e4e00000-0000-0000-0000-000000000003')),
  3, 'cada alta de cliente crea su fila en client_internal');

-- 5-6. El alta deja los campos en client_internal y vacíos en clients
select is(
  (select row(notes, anamnesis, commercial_flags, health_level, health_override)::text
     from public.clients where id = 'e4e00000-0000-0000-0000-000000000001'),
  row('', '', '{}'::text[], 'gris', null::text)::text,
  'en clients los campos internos quedan vacíos');
select is(
  (select row(notes, anamnesis, commercial_flags, health_level, health_override, health_override_reason)::text
     from public.client_internal where client_id = 'e4e00000-0000-0000-0000-000000000001'),
  row('nota A1', 'valoración A1', '{Impago}'::text[], 'rojo', 'rojo', 'lo dijo en la llamada')::text,
  'y en client_internal están los valores del alta');

-- Cliente A1 ---------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"e4000000-0000-0000-0000-0000000000c1","account_id":"e4a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 7-12
select is((select count(*)::int from public.client_internal), 0,
  'el cliente no ve ninguna fila de client_internal, ni la suya');
select ok(
  (select commercial_flags = '{}' and health_override is null and not at_risk
          and health_detail = '{}' and risk_reasons = '{}'
     from public.clients where id = 'e4e00000-0000-0000-0000-000000000001'),
  'su ficha en clients le llega sin alertas, riesgo ni color puesto a mano');
select is(
  (select notes || '|' || anamnesis || '|' || health_level
     from public.clients where id = 'e4e00000-0000-0000-0000-000000000001'),
  '||gris', 'con los campos vacíos, no con error: la app lee con select(*)');
with u as (update public.client_internal set notes = 'me lo invento'
               where client_id = 'e4e00000-0000-0000-0000-000000000001' returning 1)
select is((select count(*)::int from u), 0, 'no puede escribir en client_internal');
select is((select count(*)::int from public.invoices), 1, 've su factura');
select ok(public.ads_kpis(now() - interval '30 days', now()) is null,
  'ads_kpis no le da nada');

-- Ana, coach de A1 -----------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"e4000000-0000-0000-0000-0000000000a2","account_id":"e4a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 13-14. La web vieja escribe las notas en clients: el trigger las lleva a client_internal
select lives_ok($$
  update public.clients set notes = 'nota nueva'
   where id = 'e4e00000-0000-0000-0000-000000000001'
$$, 'el coach guarda notas en clients como hacía la web vieja');
select is(
  (select (select notes from public.client_internal where client_id = 'e4e00000-0000-0000-0000-000000000001')
          || '|' ||
          (select notes from public.clients where id = 'e4e00000-0000-0000-0000-000000000001')),
  'nota nueva|', 'la nota acaba en client_internal y clients sigue vacía');

-- 15. Cambiar otro campo interno no pisa los que no se tocan
update public.clients set health_level = 'verde'
 where id = 'e4e00000-0000-0000-0000-000000000001';
select is(
  (select notes || '|' || health_level from public.client_internal
    where client_id = 'e4e00000-0000-0000-0000-000000000001'),
  'nota nueva|verde', 'un update de clients solo desvía las columnas que cambia');

-- 16-19
select is((select count(*)::int from public.client_internal), 1,
  'el coach ve la fila interna de su cliente y no la de los de otro coach');
with u as (update public.client_internal set notes = 'de Ana'
               where client_id = 'e4e00000-0000-0000-0000-000000000001' returning 1)
select is((select count(*)::int from u), 1, 'y la edita');
with u as (update public.client_internal set notes = 'de Ana'
               where client_id = 'e4e00000-0000-0000-0000-000000000002' returning 1)
select is((select count(*)::int from u), 0, 'la del cliente de Bruno no');
select throws_ok($$
  update public.client_internal set client_id = 'e4e00000-0000-0000-0000-000000000002'
   where client_id = 'e4e00000-0000-0000-0000-000000000001'
$$, '42501', null, 'no puede colgar la fila de otra ficha');

-- 20-21. Facturas y anuncios
select is((select count(*)::int from public.invoices), 0,
  'el coach ya no lee facturas (llevan NIF y dirección del cliente)');
select ok(public.ads_kpis(now() - interval '30 days', now()) is null,
  'ni las cifras de anuncios');

-- 22-25. Chat antiguo
select is(
  (select array_agg(distinct channel order by channel) from public.chat_messages),
  array['cliente:e4e00000-0000-0000-0000-000000000001', 'general'],
  'lee el canal del equipo y el de su cliente, no el del cliente de Bruno');
select lives_ok($$
  insert into public.chat_messages (channel, author_id, body)
  values ('cliente:e4e00000-0000-0000-0000-000000000001', 'e4000000-0000-0000-0000-0000000000a2', 'hola')
$$, 'escribe en el canal de su cliente');
select lives_ok($$
  insert into public.chat_messages (channel, author_id, body)
  values ('general', 'e4000000-0000-0000-0000-0000000000a2', 'hola equipo')
$$, 'y en el del equipo');
select throws_ok($$
  insert into public.chat_messages (channel, author_id, body)
  values ('cliente:e4e00000-0000-0000-0000-000000000002', 'e4000000-0000-0000-0000-0000000000a2', 'hola')
$$, '42501', null, 'pero no en el del cliente de Bruno');

-- Carla, comercial -------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"e4000000-0000-0000-0000-0000000000a4","account_id":"e4a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 26-29
select is((select count(*)::int from public.client_internal), 2,
  'comercial ve las filas internas de todas las fichas de su negocio');
select is((select count(*)::int from public.invoices), 1, 'comercial lee las facturas');
select ok(public.ads_kpis(now() - interval '30 days', now()) is null,
  'pero no las cifras de anuncios: son del admin');
select is(
  (select array_agg(distinct channel order by channel) from public.chat_messages),
  array['general'], 'en el chat antiguo, solo los canales del equipo');

-- Admin de A ------------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"e4000000-0000-0000-0000-0000000000a1","account_id":"e4a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 30-33
select is((select count(*)::int from public.client_internal), 2,
  'el admin ve las filas internas de su negocio, no las de B');
select is((select count(*)::int from public.invoices), 1, 'el admin lee las facturas');
select ok(public.ads_kpis(now() - interval '30 days', now()) is not null,
  'el admin tiene las cifras de anuncios');
select is(
  (select array_agg(distinct channel order by channel) from public.chat_messages),
  array['cliente:e4e00000-0000-0000-0000-000000000001',
        'cliente:e4e00000-0000-0000-0000-000000000002', 'general'],
  'el admin lee todos los canales');

-- Semáforo ---------------------------------------------------------------------------------
reset role;

-- 34-38
select lives_ok($$ select public.evaluate_client_risk() $$,
  'el semáforo corre sobre client_internal');
select is(
  (select health_level from public.client_internal
    where client_id = 'e4e00000-0000-0000-0000-000000000001'),
  'rojo', 'con un color puesto a mano manda ese color');
select is(
  (select health_detail ->> 'auto_level' from public.client_internal
    where client_id = 'e4e00000-0000-0000-0000-000000000001'),
  'gris', 'y debajo queda el que sale de los datos (sin datos: gris)');
select is(
  (select count(*)::int from public.clients
    where id in ('e4e00000-0000-0000-0000-000000000001',
                 'e4e00000-0000-0000-0000-000000000002',
                 'e4e00000-0000-0000-0000-000000000003')
      and (health_level <> 'gris' or at_risk or risk_checked_at is not null
           or health_detail <> '{}' or notes <> '')),
  0, 'clients sigue sin nada interno después de la pasada');
select is(
  (select count(*)::int from public.client_internal
    where client_id in ('e4e00000-0000-0000-0000-000000000001',
                        'e4e00000-0000-0000-0000-000000000002',
                        'e4e00000-0000-0000-0000-000000000003')
      and risk_checked_at is not null),
  3, 'la pasada deja su marca en client_internal');

select * from finish();
rollback;
