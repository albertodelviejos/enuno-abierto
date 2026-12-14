-- Endurecimiento, fase 4 — 20261213220708_endurecimiento_fase_4.sql
-- (docs/AUDITORIA-2026-12-13.md: N16, sección P3 y A16)
--
-- Cada bloque reproduce el hallazgo con un JWT simulado por rol y por negocio: si alguien
-- deshace el arreglo, CI se pone rojo.
--
-- El bloque de reservas comprueba el arreglo de 20261213220743_reservas_sin_recursion.sql:
-- las policies de group_sessions y session_bookings se leían la una a la otra, y Postgres
-- cortaba con 42P17 al expandirlas. Ahora cada uno lee y ve lo suyo.
--
-- Negocios: A = f4a…01 (dominio propio entrenaconana.test), B = f4b…02,
--           Z = f4c…03 (slug 'entrenaconana', sin dominio: choca con el de A),
--           W = f4d…04 (slug 'www').
-- Gente de A: admin (…a1), Ana coach de A1 (…a2), Iñaki coach de A2 y DADO DE BAJA (…a3),
--             cliente A1 (usuario …c1), cliente A2 (usuario …c2).
-- De B: admin (…b1), ficha B1 sin usuario, un pago pagado con su factura.
-- Sin negocio: …d1 (ni perfil ni ficha).

begin;
select plan(89);

-- Estructura -------------------------------------------------------------------------

-- 1-2. search_path fijo (7 y 8), y que no vuelva a quedar ninguna sin fijar
select is(
  (select count(*)::int
     from pg_proc p
    where p.oid in ('public.register_device_token(text,text,text,text)'::regprocedure,
                    'public.unregister_device_token(text)'::regprocedure,
                    'public.health_level_from(numeric,numeric,numeric)'::regprocedure,
                    'public.worst_health_level(text[])'::regprocedure,
                    'public.set_landing_data_key(text,text)'::regprocedure)
      and exists (select 1 from unnest(p.proconfig) c
                   where c in ('search_path=""', 'search_path='))),
  5, 'Las RPC de push y las tres del advisor tienen search_path vacío');

select is(
  array(select p.proname::text
          from pg_proc p
         where p.pronamespace = 'public'::regnamespace
           and p.prokind = 'f'
           and not exists (select 1 from pg_depend d
                            where d.classid = 'pg_proc'::regclass and d.objid = p.oid
                              and d.deptype = 'e')
           and not exists (select 1 from unnest(p.proconfig) c
                            where c like 'search_path=%')
         order by 1),
  '{}'::text[],
  'Ninguna función de public se queda con el search_path mutable');

-- 3. device_tokens.account_id obligatorio (7)
select col_not_null('public', 'device_tokens', 'account_id',
  'device_tokens.account_id es NOT NULL');

-- 4-8. profiles: UPDATE solo de full_name y role para authenticated (3)
select ok(not has_table_privilege('authenticated', 'public.profiles', 'update'),
  'authenticated ya no tiene UPDATE sobre la tabla profiles entera');
select ok(has_column_privilege('authenticated', 'public.profiles', 'full_name', 'update')
          and has_column_privilege('authenticated', 'public.profiles', 'role', 'update'),
  'authenticated puede actualizar full_name y role (profile-form, team-table)');
select ok(not has_column_privilege('authenticated', 'public.profiles', 'id', 'update')
          and not has_column_privilege('authenticated', 'public.profiles', 'account_id', 'update')
          and not has_column_privilege('authenticated', 'public.profiles', 'active', 'update')
          and not has_column_privilege('authenticated', 'public.profiles', 'created_at', 'update'),
  'authenticated no puede actualizar id, account_id, active ni created_at');
select ok(not has_any_column_privilege('anon', 'public.profiles', 'update'),
  'anon no puede actualizar ninguna columna de profiles');
select ok(has_table_privilege('service_role', 'public.profiles', 'update'),
  'service_role sigue pudiendo (equipo/crear, ops/access)');

-- 9-13. Índices de A16, sin importar su nombre: alguno empieza por esas columnas
select ok(exists (
  select 1 from pg_index i
   where i.indrelid = 'public.appointments'::regclass
     and i.indkey[0] = (select attnum from pg_attribute
                         where attrelid = 'public.appointments'::regclass and attname = 'closer_id')
     and i.indkey[1] = (select attnum from pg_attribute
                         where attrelid = 'public.appointments'::regclass and attname = 'starts_at')),
  'appointments(closer_id, starts_at) tiene índice (el del unique)');
select ok(exists (
  select 1 from pg_index i
   where i.indrelid = 'public.leads'::regclass
     and i.indkey[0] = (select attnum from pg_attribute
                         where attrelid = 'public.leads'::regclass and attname = 'status')),
  'leads(status) tiene índice');
select ok(exists (
  select 1 from pg_index i
   where i.indrelid = 'public.form_submissions'::regclass
     and i.indkey[0] = (select attnum from pg_attribute
                         where attrelid = 'public.form_submissions'::regclass and attname = 'form_id')),
  'form_submissions(form_id) tiene índice');
select ok(exists (
  select 1 from pg_index i
   where i.indrelid = 'public.form_requests'::regclass
     and i.indkey[0] = (select attnum from pg_attribute
                         where attrelid = 'public.form_requests'::regclass and attname = 'form_id')),
  'form_requests(form_id) tiene índice');
select ok(exists (
  select 1 from pg_index i
   where i.indrelid = 'public.payments'::regclass
     and i.indkey[0] = (select attnum from pg_attribute
                         where attrelid = 'public.payments'::regclass and attname = 'plan_id')),
  'payments(plan_id) tiene índice');

-- 14-17. Policies con (select …) (10). La primera lista las que siguen llamando a
-- current_account_id() o my_role() sin envolver: tiene que salir vacía. Si no, el WARNING
-- de la migración dice por qué no se dejaron reescribir.
select is(
  array(select tablename || ' · ' || policyname
          from pg_policies
         where schemaname = 'public'
           and regexp_replace(coalesce(qual, '') || ' ' || coalesce(with_check, ''),
                 '\( SELECT (public\.)?(current_account_id|my_role)\(\) AS (current_account_id|my_role)\)',
                 '', 'g')
               ~ '(current_account_id|my_role)\(\)'
         order by 1),
  '{}'::text[],
  'Ninguna policy de public llama a current_account_id() ni a my_role() fuera de un (select …)');

select ok(
  (select qual from pg_policies
    where schemaname = 'public' and tablename = 'clients'
      and policyname = 'clients: admin y comercial gestionan')
    ~ '^\(\( SELECT (public\.)?my_role\(\) AS my_role\) = ANY ',
  'una policy reescrita: misma comparación, con my_role() envuelto');

select is(
  (select with_check from pg_policies
    where schemaname = 'public' and tablename = 'profiles'
      and policyname = 'profiles: admin edita todos'),
  'true', 'lo que no llamaba a esas funciones no cambia (WITH CHECK (true) de profiles)');

select is(
  (select cmd || ' ' || permissive || ' ' || roles::text from pg_policies
    where schemaname = 'public' and tablename = 'set_logs'
      and policyname = 'set_logs: cliente corrige las suyas'),
  'UPDATE PERMISSIVE {authenticated}',
  'ALTER POLICY no cambia comando, tipo ni roles');

-- 18-21. Buckets: las listas exactas, las mismas que comprueba la web (11)
select is(
  array(select m from storage.buckets b, unnest(b.allowed_mime_types) m
         where b.id = 'fotos-progreso' order by 1),
  array['image/gif', 'image/heic', 'image/heif', 'image/jpeg', 'image/png', 'image/webp'],
  'fotos-progreso: solo imágenes rasterizadas');

select is(
  array(select m from storage.buckets b, unnest(b.allowed_mime_types) m
         where b.id = 'adjuntos-chat' order by 1),
  array['application/pdf',
        'audio/aac', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/webm',
        'image/gif', 'image/heic', 'image/heif', 'image/jpeg', 'image/png', 'image/webp',
        'video/mp4', 'video/quicktime', 'video/webm'],
  'adjuntos-chat: imágenes, PDF, audio (notas de voz) y vídeo comunes');

select ok(not exists (
  select 1 from storage.buckets b, unnest(b.allowed_mime_types) m
   where b.id in ('fotos-progreso', 'adjuntos-chat')
     and (m in ('text/html', 'image/svg+xml') or m like '%*%' or m like '%;%')),
  'ni text/html, ni image/svg+xml, ni comodines, ni parámetros');

select is(
  (select array_agg(file_size_limit order by id) from storage.buckets
    where id in ('fotos-progreso', 'adjuntos-chat')),
  array[10485760, 10485760]::bigint[],
  'el tope de 10 MB no cambia');

-- 22-23. Las dos del semáforo siguen calculando igual con search_path vacío (8)
select is(public.health_level_from(80, 70, 50), 'verde',
  'health_level_from funciona con search_path vacío');
select is(public.worst_health_level(array['verde', 'azul', 'rojo']), 'rojo',
  'worst_health_level funciona con search_path vacío');

-- Fixtures ---------------------------------------------------------------------------
set local session_replication_role = 'replica';

insert into public.accounts (id, name, slug, custom_domain) values
  ('f4a00000-0000-0000-0000-000000000001', 'Fase 4 A', 'fasecuatroa', 'entrenaconana.test'),
  ('f4b00000-0000-0000-0000-000000000002', 'Fase 4 B', 'fasecuatrob', null),
  ('f4c00000-0000-0000-0000-000000000003', 'Fase 4 Z', 'entrenaconana', null),
  ('f4d00000-0000-0000-0000-000000000004', 'Fase 4 W', 'www', null);

insert into auth.users (id, email) values
  ('f4000000-0000-0000-0000-0000000000a1', 'admina@fase4.test'),
  ('f4000000-0000-0000-0000-0000000000a2', 'ana@fase4.test'),
  ('f4000000-0000-0000-0000-0000000000a3', 'inaki@fase4.test'),
  ('f4000000-0000-0000-0000-0000000000c1', 'cliente1@fase4.test'),
  ('f4000000-0000-0000-0000-0000000000c2', 'cliente2@fase4.test'),
  ('f4000000-0000-0000-0000-0000000000b1', 'adminb@fase4.test'),
  ('f4000000-0000-0000-0000-0000000000d1', 'nadie@fase4.test');

insert into public.profiles (id, full_name, role, account_id, active) values
  ('f4000000-0000-0000-0000-0000000000a1', 'Admin A', 'admin', 'f4a00000-0000-0000-0000-000000000001', true),
  ('f4000000-0000-0000-0000-0000000000a2', 'Ana', 'coach', 'f4a00000-0000-0000-0000-000000000001', true),
  ('f4000000-0000-0000-0000-0000000000a3', 'Iñaki', 'coach', 'f4a00000-0000-0000-0000-000000000001', false),
  ('f4000000-0000-0000-0000-0000000000b1', 'Admin B', 'admin', 'f4b00000-0000-0000-0000-000000000002', true);

insert into public.clients (id, account_id, full_name, email, user_id, coach_id, status) values
  ('f4e00000-0000-0000-0000-000000000001', 'f4a00000-0000-0000-0000-000000000001',
   'Cliente A1', 'cliente1@fase4.test', 'f4000000-0000-0000-0000-0000000000c1',
   'f4000000-0000-0000-0000-0000000000a2', 'activo'),
  ('f4e00000-0000-0000-0000-000000000002', 'f4a00000-0000-0000-0000-000000000001',
   'Cliente A2', 'cliente2@fase4.test', 'f4000000-0000-0000-0000-0000000000c2',
   'f4000000-0000-0000-0000-0000000000a3', 'activo'),
  ('f4e00000-0000-0000-0000-000000000003', 'f4b00000-0000-0000-0000-000000000002',
   'Cliente B1', 'clienteb1@fase4.test', null, null, 'activo');

-- Programas: PA (A) con dos sesiones suyas y una colgada desde B; PB (B) con una
insert into public.programs (id, account_id, name, weeks) values
  ('f4f00000-0000-0000-0000-00000000000a', 'f4a00000-0000-0000-0000-000000000001', 'Programa A', 1),
  ('f4f00000-0000-0000-0000-00000000000b', 'f4b00000-0000-0000-0000-000000000002', 'Programa B', 1);

insert into public.program_sessions (id, account_id, program_id, week, weekday, title) values
  ('f4f10000-0000-0000-0000-000000000001', 'f4a00000-0000-0000-0000-000000000001',
   'f4f00000-0000-0000-0000-00000000000a', 1, 1, 'Lunes A'),
  ('f4f10000-0000-0000-0000-000000000002', 'f4a00000-0000-0000-0000-000000000001',
   'f4f00000-0000-0000-0000-00000000000a', 1, 3, 'Miércoles A'),
  ('f4f10000-0000-0000-0000-000000000003', 'f4b00000-0000-0000-0000-000000000002',
   'f4f00000-0000-0000-0000-00000000000a', 1, 2, 'Colada desde B'),
  ('f4f10000-0000-0000-0000-000000000004', 'f4b00000-0000-0000-0000-000000000002',
   'f4f00000-0000-0000-0000-00000000000b', 1, 1, 'De B');

-- Sesiones de entreno: S1 de A1, S2 de A2
insert into public.client_sessions (id, account_id, client_id, date, title) values
  ('f4510000-0000-0000-0000-000000000001', 'f4a00000-0000-0000-0000-000000000001',
   'f4e00000-0000-0000-0000-000000000001', current_date, 'S1'),
  ('f4510000-0000-0000-0000-000000000002', 'f4a00000-0000-0000-0000-000000000001',
   'f4e00000-0000-0000-0000-000000000002', current_date, 'S2');

-- Planes de nutrición: MP1 → D1 → M1 de A1; MP2 → D2 → M2 de A2
insert into public.meal_plans (id, account_id, client_id, name) values
  ('f4710000-0000-0000-0000-000000000001', 'f4a00000-0000-0000-0000-000000000001',
   'f4e00000-0000-0000-0000-000000000001', 'Plan A1'),
  ('f4710000-0000-0000-0000-000000000002', 'f4a00000-0000-0000-0000-000000000001',
   'f4e00000-0000-0000-0000-000000000002', 'Plan A2');
insert into public.meal_plan_days (id, account_id, plan_id, day_index) values
  ('f4720000-0000-0000-0000-000000000001', 'f4a00000-0000-0000-0000-000000000001',
   'f4710000-0000-0000-0000-000000000001', 1),
  ('f4720000-0000-0000-0000-000000000002', 'f4a00000-0000-0000-0000-000000000001',
   'f4710000-0000-0000-0000-000000000002', 1);
insert into public.meals (id, account_id, day_id, slot) values
  ('f4730000-0000-0000-0000-000000000001', 'f4a00000-0000-0000-0000-000000000001',
   'f4720000-0000-0000-0000-000000000001', 'comida'),
  ('f4730000-0000-0000-0000-000000000002', 'f4a00000-0000-0000-0000-000000000001',
   'f4720000-0000-0000-0000-000000000002', 'comida');

-- Un pago de B ya facturado
insert into public.payments (id, account_id, client_id, program, amount, status, paid_at) values
  ('f4900000-0000-0000-0000-00000000000b', 'f4b00000-0000-0000-0000-000000000002',
   'f4e00000-0000-0000-0000-000000000003', 'Programa B', 100, 'pagado', now());
insert into public.invoices (id, account_id, year, seq, payment_id, client_id, concept, total) values
  ('f4910000-0000-0000-0000-00000000000b', 'f4b00000-0000-0000-0000-000000000002',
   extract(year from current_date)::int, 1, 'f4900000-0000-0000-0000-00000000000b',
   'f4e00000-0000-0000-0000-000000000003', 'Programa B', 100);

-- Agenda pública de A: un hueco de 9 a 10 todos los días
insert into public.closer_schedules (account_id, closer_id, weekday, start_time, end_time, slot_minutes)
select 'f4a00000-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-0000000000a1',
       g, '09:00', '10:00', 60
  from generate_series(0, 6) g;

-- Reservas: una sesión de grupo de Ana dentro de dos días y un bono de A1
insert into public.booking_settings (account_id) values ('f4a00000-0000-0000-0000-000000000001');
insert into public.group_sessions (id, account_id, title, coach_id, starts_at) values
  ('f4600000-0000-0000-0000-000000000001', 'f4a00000-0000-0000-0000-000000000001',
   'Funcional', 'f4000000-0000-0000-0000-0000000000a2', now() + interval '2 days');
insert into public.session_packs (id, account_id, client_id, total_uses) values
  ('f4610000-0000-0000-0000-000000000001', 'f4a00000-0000-0000-0000-000000000001',
   'f4e00000-0000-0000-0000-000000000001', 5);

insert into public.landing_config (account_id, data) values
  ('f4a00000-0000-0000-0000-000000000001', '{}'::jsonb);

set local session_replication_role = 'origin';

-- Sin sesión (anon): agenda y resolución por host -----------------------------------------
set local role anon;

-- 24-26. available_slots: days_ahead acotado a 60 sin recortar lo que pide la web (5)
select is(
  (select count(*)::int from public.available_slots('f4a00000-0000-0000-0000-000000000001', 100000)),
  (select count(*)::int from public.available_slots('f4a00000-0000-0000-0000-000000000001', 60)),
  'pedir 100000 días da lo mismo que pedir 60');
select ok(
  (select count(*) from public.available_slots('f4a00000-0000-0000-0000-000000000001', 14))
    between 1 and
  (select count(*) - 1 from public.available_slots('f4a00000-0000-0000-0000-000000000001', 60)),
  '14 días (api/agenda/slots) sigue dando sus huecos, menos que 60');
select ok(
  (select max(starts_at) from public.available_slots('f4a00000-0000-0000-0000-000000000001', 100000))
    < now() + interval '62 days',
  'ningún hueco más allá de 60 días');

-- 27-34. account_by_host y quien la usa (9)
select is(public.account_by_host('entrenaconana.test'), 'f4a00000-0000-0000-0000-000000000001'::uuid,
  'el dominio propio exacto gana al slug de otro negocio sin dominio');
select is(public.account_by_host('www.entrenaconana.test'), 'f4a00000-0000-0000-0000-000000000001'::uuid,
  'www.<dominio-propio> resuelve igual que el dominio (y no al negocio con slug www)');
select is(public.account_by_host('fasecuatroa.enuno.app'), 'f4a00000-0000-0000-0000-000000000001'::uuid,
  'el subdominio <slug>.enuno.app sigue resolviendo');
select is(public.account_by_host('entrenaconana.enuno.app'), 'f4c00000-0000-0000-0000-000000000003'::uuid,
  'y el de Z, cuyo slug coincide con el dominio de A, también');
select ok(public.account_by_host('nadie.test') is null, 'un host desconocido no resuelve');
select is(public.branding_by_host('www.entrenaconana.test') ->> 'account_id',
  'f4a00000-0000-0000-0000-000000000001',
  'branding_by_host con www da la marca del dominio propio');
select is(public.landing_by_host('www.entrenaconana.test') ->> 'account_id',
  'f4a00000-0000-0000-0000-000000000001',
  'landing_by_host con www también (usa account_by_host)');
select is(public.landing_by_host('entrenaconana.test') ->> 'account_id',
  'f4a00000-0000-0000-0000-000000000001',
  'landing_by_host con el dominio exacto no se lo queda Z');

-- Cliente A1 -------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"f4000000-0000-0000-0000-0000000000c1","account_id":"f4a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 35-38. set_logs (4): su serie, sí; moverla a la sesión de otro cliente, no
select lives_ok($$
  insert into public.set_logs (client_id, session_id, block_index, exercise_index, set_no, reps)
  values ('f4e00000-0000-0000-0000-000000000001', 'f4510000-0000-0000-0000-000000000001', 0, 0, 1, 8)
$$, 'el cliente registra una serie de su sesión');
select throws_ok($$
  update public.set_logs set session_id = 'f4510000-0000-0000-0000-000000000002'
   where client_id = 'f4e00000-0000-0000-0000-000000000001'
$$, '42501', null, 'el cliente NO puede mover su serie a la sesión de otro cliente');
select lives_ok($$
  update public.set_logs set reps = 12
   where client_id = 'f4e00000-0000-0000-0000-000000000001'
$$, 'pero sí corregirla en su sesión');
select is(
  (select reps from public.set_logs
    where session_id = 'f4510000-0000-0000-0000-000000000001' and set_no = 1),
  12, 'y la corrección se guarda');

-- 39-42. meal_logs (4): igual con la comida
select lives_ok($$
  insert into public.meal_logs (client_id, meal_id)
  values ('f4e00000-0000-0000-0000-000000000001', 'f4730000-0000-0000-0000-000000000001')
$$, 'el cliente marca una comida de su plan');
select throws_ok($$
  update public.meal_logs set meal_id = 'f4730000-0000-0000-0000-000000000002'
   where client_id = 'f4e00000-0000-0000-0000-000000000001'
$$, '42501', null, 'el cliente NO puede apuntarla a una comida del plan de otro cliente');
select lives_ok($$
  update public.meal_logs set note = 'hecho'
   where client_id = 'f4e00000-0000-0000-0000-000000000001'
$$, 'pero sí editar la suya');
select is(
  (select note from public.meal_logs
    where meal_id = 'f4730000-0000-0000-0000-000000000001' and date = current_date),
  'hecho', 'y el cambio se guarda');

-- 43-50. Reservas como cliente (12). Sin 42P17: el ciclo de policies está roto.
select is((select count(*)::int from public.group_sessions), 0,
  'el cliente sin reserva no ve ninguna sesión de grupo (y leer no da recursión)');
select is((select count(*)::int from public.session_bookings), 0,
  'lee session_bookings sin recursión: aún no tiene reservas');
select is((select count(*)::int from public.session_waitlist), 0,
  'y session_waitlist, igual');
select is((select count(*)::int from public.session_packs), 1,
  'el cliente lee su bono (session_packs no entra en el ciclo)');
select is((select count(*)::int from public.pack_uses), 0,
  'y pack_uses, que pasa por session_packs, tampoco');
select is(public.book_group_session('f4600000-0000-0000-0000-000000000001'), 'reservada',
  'el cliente reserva plaza por la RPC');
select is(
  (select my_status from public.available_group_sessions()
    where id = 'f4600000-0000-0000-0000-000000000001'),
  'reservada', 'y la ve reservada en available_group_sessions()');
select is(
  (select title from public.group_sessions where id = 'f4600000-0000-0000-0000-000000000001'),
  'Funcional',
  'con la reserva hecha, el cliente ve la sesión en group_sessions (el bug b.id lo impedía)');

-- 50-53. Push nativo (7), con negocio
select lives_ok(
  $$ select public.register_device_token('tok-fase4-a1', 'ios', 'iPhone', '1.0.0') $$,
  'el cliente registra su token');
select is(
  (select account_id from public.device_tokens where token = 'tok-fase4-a1'),
  'f4a00000-0000-0000-0000-000000000001'::uuid,
  'el token queda en su negocio');
select lives_ok($$ select public.unregister_device_token('tok-fase4-a1') $$,
  'y lo da de baja al cerrar sesión');
select is((select count(*)::int from public.device_tokens where token = 'tok-fase4-a1'), 0,
  'ya no está');

-- Sin negocio (ni perfil ni ficha) ----------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"f4000000-0000-0000-0000-0000000000d1","role":"authenticated"}';

-- 54. register_device_token no falla: no hay dónde guardarlo y no lo guarda
select lives_ok(
  $$ select public.register_device_token('tok-fase4-nadie', 'android') $$,
  'sin negocio, registrar el token no falla');

-- Coach Ana (A1 es suya; A2 no) ------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"f4000000-0000-0000-0000-0000000000a2","account_id":"f4a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 55-60. N16 (1)
select throws_ok(
  $$ select public.assign_program('f4e00000-0000-0000-0000-000000000001',
                                  'f4f00000-0000-0000-0000-00000000000b', current_date) $$,
  'P0001', 'Programa no encontrado',
  'assign_program no copia un programa de otro negocio');
select is(
  (select count(*)::int from public.client_programs
    where client_id = 'f4e00000-0000-0000-0000-000000000001'),
  0, 'y no deja la asignación a medias');
select lives_ok(
  $$ select public.assign_program('f4e00000-0000-0000-0000-000000000001',
       'f4f00000-0000-0000-0000-00000000000a',
       current_date + (8 - extract(isodow from current_date)::int)) $$,
  'un programa de su negocio, sí');
select is(
  (select array_agg(title order by date) from public.client_sessions
    where client_id = 'f4e00000-0000-0000-0000-000000000001' and assignment_id is not null),
  array['Lunes A', 'Miércoles A'],
  'copia sus sesiones y no la que otro negocio colgó de ese programa');
select throws_ok($$
  insert into public.client_programs (client_id, program_id, start_date)
  values ('f4e00000-0000-0000-0000-000000000001', 'f4f00000-0000-0000-0000-00000000000b', current_date)
$$, '42501', null, 'por la API tampoco se asigna un programa de otro negocio');
select lives_ok($$
  insert into public.client_programs (client_id, program_id, start_date)
  values ('f4e00000-0000-0000-0000-000000000001', 'f4f00000-0000-0000-0000-00000000000a', current_date)
$$, 'pero sí uno propio');

-- 61-64. set_logs y meal_logs por el camino del coach (4)
select throws_ok($$
  insert into public.set_logs (client_id, session_id, block_index, exercise_index, set_no, reps)
  values ('f4e00000-0000-0000-0000-000000000001', 'f4510000-0000-0000-0000-000000000002', 0, 0, 2, 5)
$$, '42501', null, 'el coach NO puede colgar una serie de su cliente en la sesión de otro');
select lives_ok($$
  insert into public.set_logs (client_id, session_id, block_index, exercise_index, set_no, reps)
  values ('f4e00000-0000-0000-0000-000000000001', 'f4510000-0000-0000-0000-000000000001', 1, 0, 1, 5)
$$, 'en la sesión de su cliente, sí');
select throws_ok($$
  insert into public.meal_logs (client_id, meal_id)
  values ('f4e00000-0000-0000-0000-000000000001', 'f4730000-0000-0000-0000-000000000002')
$$, '42501', null, 'el coach NO puede apuntar a su cliente una comida del plan de otro');
select lives_ok($$
  insert into public.meal_logs (client_id, meal_id, date)
  values ('f4e00000-0000-0000-0000-000000000001', 'f4730000-0000-0000-0000-000000000001',
          current_date - 1)
$$, 'una de su plan, sí');

-- 65-72. Reservas como staff (12)
select is((select count(*)::int from public.group_sessions), 1,
  'el coach lee las sesiones de su negocio sin recursión');
select is((select count(*)::int from public.session_bookings), 1,
  'y la reserva de su cliente en su sesión');
select is((select count(*)::int from public.session_waitlist), 0,
  'y session_waitlist, sin recursión');
select lives_ok(
  $$ update public.group_sessions set title = 'Funcional+'
      where id = 'f4600000-0000-0000-0000-000000000001' $$,
  'editar una sesión con WHERE ya no da 42P17');
select lives_ok($$
  insert into public.group_sessions (title, coach_id, starts_at)
  values ('Otra', 'f4000000-0000-0000-0000-0000000000a2', now() + interval '3 days')
$$, 'crear una sesión sin RETURNING no lee: pasa');
select is(
  (select count(*)::int from public.session_roster('f4600000-0000-0000-0000-000000000001')),
  1, 'session_roster (security definer) da la reserva del cliente');
select lives_ok($$ select * from public.session_booked_counts(now()) $$,
  'session_booked_counts (security definer) funciona');
select is((select count(*)::int from public.session_packs), 1,
  'el coach lee el bono de su cliente');

-- Coach Iñaki, DADO DE BAJA (active = false) ------------------------------------------------
set local request.jwt.claims to
  '{"sub":"f4000000-0000-0000-0000-0000000000a3","account_id":"f4a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 73-76. Baja de staff (2)
select is(public.my_role(), null, 'dado de baja: my_role() es NULL');
select is(public.can_manage_client('f4e00000-0000-0000-0000-000000000002'), false,
  'y ya no gestiona a su cliente, aunque siga siendo su coach_id');
select is((select count(*)::int from public.clients), 0,
  'no ve ninguna ficha (tampoco la suya por coach_id)');
select is((select count(*)::int from public.profiles), 0,
  'ni perfiles, ni el suyo: el panel le dice que no tiene negocio');

-- 77-78. Se deshace con active = true
reset role;
update public.profiles set active = true where id = 'f4000000-0000-0000-0000-0000000000a3';
set local role authenticated;

select is(public.my_role(), 'coach'::public.app_role, 'reactivado, vuelve a ser coach');
select is((select count(*)::int from public.clients), 1, 'y vuelve a ver a su cliente');

-- Admin de A -----------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"f4000000-0000-0000-0000-0000000000a1","account_id":"f4a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 79. set_logs: el admin gestiona a A1 y a A2, pero la serie de A1 no va a la sesión de A2 (4)
select throws_ok($$
  insert into public.set_logs (client_id, session_id, block_index, exercise_index, set_no, reps)
  values ('f4e00000-0000-0000-0000-000000000001', 'f4510000-0000-0000-0000-000000000002', 2, 0, 1, 5)
$$, '42501', null, 'ni el admin cruza series entre clientes');

-- 80. create_invoice (6): la factura de un pago de B no sale en A
select throws_ok(
  $$ select public.create_invoice('f4900000-0000-0000-0000-00000000000b') $$,
  'P0001', 'El pago no existe o no está pagado',
  'create_invoice no devuelve la factura de un pago de otro negocio');

-- 81. set_landing_data_key (8) sigue funcionando con search_path vacío
select lives_ok($$ select public.set_landing_data_key('brief_fase4', 'hola') $$,
  'set_landing_data_key funciona con search_path vacío');

-- 82-83. profiles (3)
select throws_ok(
  $$ update public.profiles set id = 'f4000000-0000-0000-0000-0000000000d1'
      where id = 'f4000000-0000-0000-0000-0000000000a2' $$,
  '42501', null, 'el admin NO puede cambiar el id de un perfil');
select throws_ok(
  $$ update public.profiles set account_id = 'f4b00000-0000-0000-0000-000000000002'
      where id = 'f4000000-0000-0000-0000-0000000000a2' $$,
  '42501', null, 'ni su account_id');

-- 84-87. Lo que sí hace la web, como admin (team-table) y como uno mismo (profile-form)
select lives_ok(
  $$ update public.profiles set role = 'comercial' where id = 'f4000000-0000-0000-0000-0000000000a2' $$,
  'el admin puede cambiar el rol (team-table.tsx)');
select is(
  (select role from public.profiles where id = 'f4000000-0000-0000-0000-0000000000a2'),
  'comercial'::public.app_role, 'y el rol se guarda');

set local request.jwt.claims to
  '{"sub":"f4000000-0000-0000-0000-0000000000a2","account_id":"f4a00000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  $$ update public.profiles set full_name = 'Ana Nueva' where id = 'f4000000-0000-0000-0000-0000000000a2' $$,
  'cada uno puede cambiar su nombre (profile-form.tsx)');
select is(
  (select full_name from public.profiles where id = 'f4000000-0000-0000-0000-0000000000a2'),
  'Ana Nueva', 'y el nombre se guarda');

-- Comprobaciones sin RLS -------------------------------------------------------------------
reset role;

-- 88. (7) sin negocio no se guardó nada

select is(
  (select count(*)::int from public.device_tokens where token = 'tok-fase4-nadie'),
  0, 'el token de quien no tiene negocio no se guardó');

select * from finish();
rollback;
