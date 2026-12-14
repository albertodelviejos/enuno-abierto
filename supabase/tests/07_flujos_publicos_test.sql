-- Flujos públicos — 20261213175454_flujos_publicos.sql
-- (docs/AUDITORIA-2026-09-08.md §6 y docs/AUDITORIA-2026-12-13.md N12, N13)
--
-- Las funciones se llaman como postgres, que es lo que hace la web con service role: sin
-- sesión, sin current_account_id(). Justo el contexto en el que antes fallaba el NOT NULL
-- de account_id.

begin;
select plan(32);

-- Permisos ---------------------------------------------------------------------------

-- 1-2. Las funciones nuevas son solo de service_role
select ok(
  not has_function_privilege('anon', 'public.complete_onboarding(uuid,uuid,jsonb,text,text,text,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.complete_onboarding(uuid,uuid,jsonb,text,text,text,text)', 'execute')
  and not has_function_privilege('anon', 'public.submit_form_request(uuid,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.submit_form_request(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.check_booking_rate(uuid,text,text,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.check_booking_rate(uuid,text,text,text)', 'execute'),
  'complete_onboarding, submit_form_request y check_booking_rate: ni anon ni authenticated');

select ok(
  has_function_privilege('service_role', 'public.complete_onboarding(uuid,uuid,jsonb,text,text,text,text)', 'execute')
  and has_function_privilege('service_role', 'public.submit_form_request(uuid,jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.check_booking_rate(uuid,text,text,text)', 'execute'),
  'service_role sí las ejecuta');

-- 3. Las tablas nuevas no se leen desde la API pública
select ok(
  not has_table_privilege('anon', 'public.onboarding_links', 'select')
  and not has_table_privilege('anon', 'public.booking_attempts', 'select')
  and not has_table_privilege('authenticated', 'public.booking_attempts', 'select')
  and not has_table_privilege('authenticated', 'public.onboarding_links', 'update'),
  'anon no lee enlaces ni intentos; authenticated no lee intentos ni reescribe enlaces');

-- Fixtures ---------------------------------------------------------------------------
set local session_replication_role = 'replica';

insert into public.accounts (id, name, slug) values
  ('7a000000-0000-0000-0000-00000000000a', 'Flujos A', 'flujosa'),
  ('7b000000-0000-0000-0000-00000000000b', 'Flujos B', 'flujosb');

insert into auth.users (id, email) values
  ('70a00000-0000-0000-0000-000000000001', 'admina@flujos.test'),
  ('70a00000-0000-0000-0000-000000000002', 'coacha@flujos.test'),
  ('70a00000-0000-0000-0000-000000000003', 'otrocoacha@flujos.test'),
  ('70b00000-0000-0000-0000-000000000001', 'adminb@flujos.test');

insert into public.profiles (id, full_name, role, account_id) values
  ('70a00000-0000-0000-0000-000000000001', 'Admin A', 'admin', '7a000000-0000-0000-0000-00000000000a'),
  ('70a00000-0000-0000-0000-000000000002', 'Coach A', 'coach', '7a000000-0000-0000-0000-00000000000a'),
  ('70a00000-0000-0000-0000-000000000003', 'Otro coach A', 'coach', '7a000000-0000-0000-0000-00000000000a'),
  ('70b00000-0000-0000-0000-000000000001', 'Admin B', 'admin', '7b000000-0000-0000-0000-00000000000b');

insert into public.clients (id, account_id, full_name, email, coach_id) values
  ('71a00000-0000-0000-0000-000000000001', '7a000000-0000-0000-0000-00000000000a',
   'Cliente Uno', 'uno@flujos.test', '70a00000-0000-0000-0000-000000000002'),
  -- firmó cuando el cuestionario fallaba: contrato sin respuestas
  ('71a00000-0000-0000-0000-000000000002', '7a000000-0000-0000-0000-00000000000a',
   'Cliente Dos', 'dos@flujos.test', '70a00000-0000-0000-0000-000000000002'),
  ('71b00000-0000-0000-0000-000000000001', '7b000000-0000-0000-0000-00000000000b',
   'Cliente de B', 'b@flujos.test', null);

insert into public.forms (id, account_id, name, kind, fields) values
  ('72a00000-0000-0000-0000-000000000001', '7a000000-0000-0000-0000-00000000000a',
   'Onboarding A', 'onboarding', '[]'),
  ('72a00000-0000-0000-0000-000000000002', '7a000000-0000-0000-0000-00000000000a',
   'Check-in A', 'custom', '[]'),
  ('72b00000-0000-0000-0000-000000000001', '7b000000-0000-0000-0000-00000000000b',
   'Onboarding B', 'onboarding', '[]');

insert into public.landing_config (account_id, data) values
  ('7a000000-0000-0000-0000-00000000000a', '{"contract": "Texto A"}');

insert into public.contracts (account_id, client_id, dni, signature, contract_text) values
  ('7a000000-0000-0000-0000-00000000000a', '71a00000-0000-0000-0000-000000000002',
   '00000000X', 'data:image/png;base64,AAA', 'viejo');

insert into public.form_requests (id, account_id, form_id, client_id) values
  ('73a00000-0000-0000-0000-000000000001', '7a000000-0000-0000-0000-00000000000a',
   '72a00000-0000-0000-0000-000000000002', '71a00000-0000-0000-0000-000000000001');

insert into public.onboarding_links (id, account_id, client_id, expires_at) values
  ('74a00000-0000-0000-0000-000000000001', '7a000000-0000-0000-0000-00000000000a',
   '71a00000-0000-0000-0000-000000000001', now() + interval '14 days'),
  ('74a00000-0000-0000-0000-000000000002', '7a000000-0000-0000-0000-00000000000a',
   '71a00000-0000-0000-0000-000000000001', now() - interval '1 day'),
  ('74a00000-0000-0000-0000-000000000003', '7a000000-0000-0000-0000-00000000000a',
   '71a00000-0000-0000-0000-000000000002', now() + interval '14 days'),
  -- incoherente: dice ser de B pero apunta a un cliente de A
  ('74b00000-0000-0000-0000-000000000001', '7b000000-0000-0000-0000-00000000000b',
   '71a00000-0000-0000-0000-000000000001', now() + interval '14 days');

set local session_replication_role = 'origin';

-- §6: formulario público (/f/) -------------------------------------------------------

-- 4. Antes: 500 en todo envío válido (NOT NULL de account_id)
select is(
  public.submit_form_request('73a00000-0000-0000-0000-000000000001', '{"peso": "80"}'),
  'ok', 'un envío público válido se guarda');

-- 5.
select is(
  (select account_id from public.form_submissions
    where request_id = '73a00000-0000-0000-0000-000000000001'),
  '7a000000-0000-0000-0000-00000000000a'::uuid,
  'la respuesta queda en el negocio de la petición');

-- 6.
select is(
  public.submit_form_request('73a00000-0000-0000-0000-000000000001', '{"peso": "81"}'),
  'already_submitted', 'la misma petición no se responde dos veces');

-- N13 + §6: onboarding -----------------------------------------------------------------

-- 7. N13: el id del cliente (el de las URLs del panel) ya no sirve para firmar
select is(
  public.complete_onboarding('71a00000-0000-0000-0000-000000000001',
    '72a00000-0000-0000-0000-000000000001', '{}', 'Atacante', '99999999R', '',
    'data:image/png;base64,AAA'),
  'invalid_link', 'el id del cliente ya no es un enlace de firma');

-- 8.
select is(
  public.complete_onboarding('74a00000-0000-0000-0000-000000000002',
    '72a00000-0000-0000-0000-000000000001', '{}', 'Nombre Fiscal', '12345678Z', '',
    'data:image/png;base64,AAA'),
  'expired', 'un enlace caducado no firma');

-- 9.
select is(
  public.complete_onboarding('74b00000-0000-0000-0000-000000000001',
    null, '{}', 'Nombre Fiscal', '12345678Z', '', 'data:image/png;base64,AAA'),
  'invalid_link', 'un enlace de otro negocio que el del cliente no firma');

-- 10. §6: el cuestionario tiene que ser el del negocio del cliente
select is(
  public.complete_onboarding('74a00000-0000-0000-0000-000000000001',
    '72b00000-0000-0000-0000-000000000001', '{}', 'Nombre Fiscal', '12345678Z', '',
    'data:image/png;base64,AAA'),
  'invalid', 'no se acepta el cuestionario de otro negocio');

-- 11.
select is(
  public.complete_onboarding('74a00000-0000-0000-0000-000000000001',
    '72a00000-0000-0000-0000-000000000002', '{}', 'Nombre Fiscal', '12345678Z', '',
    'data:image/png;base64,AAA'),
  'invalid', 'ni un formulario del negocio que no sea el de onboarding');

-- 12.
select is(
  (select count(*)::int from public.contracts
    where client_id = '71a00000-0000-0000-0000-000000000001'),
  0, 'ningún intento rechazado deja contrato');

-- 13.
select is(
  public.complete_onboarding('74a00000-0000-0000-0000-000000000001',
    '72a00000-0000-0000-0000-000000000001', '{"objetivo": "Ponerme fuerte"}',
    ' Nombre Fiscal ', '12345678Z', 'Calle 1', 'data:image/png;base64,AAA'),
  'ok', 'un enlace válido completa el onboarding');

-- 14. §6: contrato Y cuestionario, los dos con su negocio
select ok(
  (select account_id from public.contracts
    where client_id = '71a00000-0000-0000-0000-000000000001')
    = '7a000000-0000-0000-0000-00000000000a'
  and (select account_id from public.form_submissions
        where client_id = '71a00000-0000-0000-0000-000000000001'
          and form_id = '72a00000-0000-0000-0000-000000000001')
    = '7a000000-0000-0000-0000-00000000000a',
  'contrato y cuestionario quedan guardados en el negocio del cliente');

-- 15.
select is(
  (select contract_text from public.contracts
    where client_id = '71a00000-0000-0000-0000-000000000001'),
  'Texto A', 'el contrato lleva el texto del negocio del cliente');

-- 16.
select is(
  (select tax_name || '|' || tax_id || '|' || tax_address from public.clients
    where id = '71a00000-0000-0000-0000-000000000001'),
  'Nombre Fiscal|12345678Z|Calle 1', 'los datos fiscales se guardan');

-- 17. §6: avisos al admin y al coach del negocio; ni al admin de B ni a otro coach
select is(
  array(select user_id from public.notifications
         where link = '/clientes/71a00000-0000-0000-0000-000000000001'
         order by user_id),
  array['70a00000-0000-0000-0000-000000000001',
        '70a00000-0000-0000-0000-000000000002']::uuid[],
  'avisa al admin y al coach del cliente, no al admin de otro negocio');

-- 18. N13: un solo uso
select is(
  public.complete_onboarding('74a00000-0000-0000-0000-000000000001',
    '72a00000-0000-0000-0000-000000000001', '{}', 'Otro', '88888888Y', '',
    'data:image/png;base64,BBB'),
  'used', 'el enlace es de un solo uso');

-- 19.
select is(
  (select dni from public.contracts
    where client_id = '71a00000-0000-0000-0000-000000000001'),
  '12345678Z', 'reusar el enlace no sobrescribe el DNI');

-- 20. Recuperación: contrato firmado sin cuestionario
select is(
  public.complete_onboarding('74a00000-0000-0000-0000-000000000003',
    '72a00000-0000-0000-0000-000000000001', '{"objetivo": "Recuperado"}', '', '', '', ''),
  'answers_saved', 'un contrato que se quedó sin cuestionario lo puede completar');

-- 21.
select ok(
  (select dni from public.contracts
    where client_id = '71a00000-0000-0000-0000-000000000002') = '00000000X'
  and exists (select 1 from public.form_submissions
               where client_id = '71a00000-0000-0000-0000-000000000002'
                 and form_id = '72a00000-0000-0000-0000-000000000001'
                 and account_id = '7a000000-0000-0000-0000-00000000000a'),
  'la recuperación guarda las respuestas sin tocar el contrato firmado');

-- N12: límite de la reserva pública -------------------------------------------------

-- 22-23. misma IP: 5 por hora en el mismo negocio
select is(
  (select count(*)::int from generate_series(1, 5) g
    where public.check_booking_rate('7a000000-0000-0000-0000-00000000000a', 'book',
                                    'ip-1', 'email-' || g) = 'ok'),
  5, 'cinco reservas por hora desde la misma IP pasan');

select is(
  public.check_booking_rate('7a000000-0000-0000-0000-00000000000a', 'book', 'ip-1', 'email-6'),
  'ip', 'la sexta desde la misma IP en una hora no');

-- 24. la IP cuenta por negocio
select is(
  public.check_booking_rate('7b000000-0000-0000-0000-00000000000b', 'book', 'ip-1', 'email-7'),
  'ok', 'la misma IP sí puede reservar en otro negocio');

-- 25-26. mismo email: 4 al día, en cualquier negocio (cada vez desde una IP distinta)
select is(
  (select count(*)::int from generate_series(1, 4) g
    where public.check_booking_rate('7a000000-0000-0000-0000-00000000000a', 'book',
                                    'ip-e' || g, 'email-x') = 'ok'),
  4, 'el mismo email reserva cuatro veces al día');

select is(
  public.check_booking_rate('7b000000-0000-0000-0000-00000000000b', 'book', 'ip-e9', 'email-x'),
  'email', 'la quinta con ese email se rechaza, aunque sea en otro negocio');

-- 27. solo se anotan los admitidos, cada uno con su negocio
select is(
  (select count(*)::int from public.booking_attempts
    where account_id = '7a000000-0000-0000-0000-00000000000a' and kind = 'book'),
  9, 'solo se anotan los intentos admitidos, con su negocio');

-- 28. huecos: 60 por hora y IP
select is(
  (select count(*)::int from generate_series(1, 61) g
    where public.check_booking_rate('7a000000-0000-0000-0000-00000000000a', 'slots',
                                    'ip-s', null) = 'ok'),
  60, 'los huecos admiten 60 consultas por hora y IP');

-- RLS de onboarding_links (el panel crea los enlaces con la sesión del coach) ----------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"70a00000-0000-0000-0000-000000000002","account_id":"7a000000-0000-0000-0000-00000000000a","role":"authenticated"}';

-- 29-30. el coach crea el enlace de su cliente, sellado con su negocio
select lives_ok(
  $$ insert into public.onboarding_links (id, client_id)
     values ('74a00000-0000-0000-0000-000000000009', '71a00000-0000-0000-0000-000000000001') $$,
  'el coach crea un enlace de onboarding para su cliente');

select is(
  (select account_id from public.onboarding_links
    where id = '74a00000-0000-0000-0000-000000000009'),
  '7a000000-0000-0000-0000-00000000000a'::uuid,
  'el enlace queda sellado con el negocio del coach');

-- 31. ni para un cliente de otro negocio
select throws_ok(
  $$ insert into public.onboarding_links (client_id)
     values ('71b00000-0000-0000-0000-000000000001') $$,
  '42501', null,
  'no se crean enlaces para clientes de otro negocio');

-- 32. ni enlaces eternos
select throws_ok(
  $$ insert into public.onboarding_links (client_id, expires_at)
     values ('71a00000-0000-0000-0000-000000000001', now() + interval '1 year') $$,
  '42501', null,
  'no se crean enlaces que caduquen en más de 30 días');

select * from finish();
rollback;
