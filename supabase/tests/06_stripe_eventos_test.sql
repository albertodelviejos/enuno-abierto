-- Stripe: registro de eventos y efectos atómicos — 20261213175404_stripe_eventos.sql
-- (docs/AUDITORIA-2026-09-08.md §4, §9; AUDITORIA-2026-12-13.md A15)
--
-- Las funciones se llaman como las llama el webhook: con el account cuya firma se
-- verificó. Cada bloque reproduce un hallazgo: si alguien deshace el arreglo, CI se
-- pone rojo.

begin;
select plan(42);

-- Estructura -------------------------------------------------------------------------

select has_table('public', 'stripe_events', 'existe stripe_events');

select is(
  (select permissive from pg_policies
    where schemaname = 'public' and tablename = 'stripe_events'
      and policyname = 'tenant_isolation'),
  'RESTRICTIVE', 'stripe_events tiene la policy restrictive tenant_isolation');

select has_trigger('public', 'stripe_events', 'set_account_id',
  'stripe_events tiene el trigger set_account_id');

select is(
  (select count(*)::int
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname like 'stripe\_%'
      and (has_function_privilege('anon', p.oid, 'execute')
           or has_function_privilege('authenticated', p.oid, 'execute'))),
  0, 'ninguna función stripe_* es ejecutable por anon ni authenticated');

select ok(
  has_function_privilege('service_role', 'public.stripe_event_claim(uuid,text,text)', 'execute')
  and has_function_privilege('service_role',
        'public.stripe_apply_checkout_paid(uuid,text,uuid,bigint,text,text,text)', 'execute')
  and has_table_privilege('service_role', 'public.stripe_events', 'select'),
  'el webhook (service_role) sí puede usarlas');

-- Fixtures ---------------------------------------------------------------------------
set local session_replication_role = 'replica';

insert into public.accounts (id, name, slug) values
  ('a6000000-0000-0000-0000-00000000000a', 'Stripe A', 'stripea'),
  ('a6000000-0000-0000-0000-00000000000b', 'Stripe B', 'stripeb');

insert into auth.users (id, email) values
  ('a6a00000-0000-0000-0000-00000000000a', 'admina@stripe.test'),
  ('a6a00000-0000-0000-0000-00000000000b', 'adminb@stripe.test');

insert into public.profiles (id, full_name, role, account_id) values
  ('a6a00000-0000-0000-0000-00000000000a', 'Admin A', 'admin', 'a6000000-0000-0000-0000-00000000000a'),
  ('a6a00000-0000-0000-0000-00000000000b', 'Admin B', 'admin', 'a6000000-0000-0000-0000-00000000000b');

insert into public.plans (id, account_id, name, price, months, installments, installment_amount) values
  ('a6c00000-0000-0000-0000-0000000000a1', 'a6000000-0000-0000-0000-00000000000a',
   'Plan A', 300, 3, 3, 100);

insert into public.clients
  (id, account_id, full_name, email, status, amount_paid, period_end, plan_id, stripe_subscription_id, payment_failed_at)
values
  ('a6d00000-0000-0000-0000-0000000000a1', 'a6000000-0000-0000-0000-00000000000a',
   'Cliente A', 'ca@stripe.test', 'activo', 0, current_date + 10,
   'a6c00000-0000-0000-0000-0000000000a1', 'sub_A', now()),
  ('a6d00000-0000-0000-0000-0000000000b1', 'a6000000-0000-0000-0000-00000000000b',
   'Cliente B', 'cb@stripe.test', 'activo', 0, current_date + 10,
   null, 'sub_B', null);

insert into public.payment_failures (account_id, client_id, stripe_invoice_id, attempt, amount) values
  ('a6000000-0000-0000-0000-00000000000a', 'a6d00000-0000-0000-0000-0000000000a1', 'in_viejo', 1, 100);

insert into public.leads (id, account_id, full_name, email) values
  ('a6e00000-0000-0000-0000-0000000000a1', 'a6000000-0000-0000-0000-00000000000a',
   'Lead A', 'leada@stripe.test');

insert into public.payments
  (id, account_id, client_id, lead_id, kind, program, plan_id, payment_mode, months, amount, status, stripe_payment_link)
values
  -- renovación fraccionada de A
  ('a6f00000-0000-0000-0000-0000000000a1', 'a6000000-0000-0000-0000-00000000000a',
   'a6d00000-0000-0000-0000-0000000000a1', null, 'renovacion', 'Programa A',
   'a6c00000-0000-0000-0000-0000000000a1', 'fraccionado', 3, 100, 'pendiente', 'plink_A1'),
  -- pago de B: el objetivo del ataque
  ('a6f00000-0000-0000-0000-0000000000b1', 'a6000000-0000-0000-0000-00000000000b',
   'a6d00000-0000-0000-0000-0000000000b1', null, 'renovacion', 'Programa B',
   null, 'completo', 1, 50, 'pendiente', 'plink_B1'),
  -- venta de A a un lead
  ('a6f00000-0000-0000-0000-0000000000a2', 'a6000000-0000-0000-0000-00000000000a',
   null, 'a6e00000-0000-0000-0000-0000000000a1', 'venta', 'Venta A',
   null, 'completo', 2, 200, 'pendiente', ''),
  -- otro pago de A, para el importe que no cuadra
  ('a6f00000-0000-0000-0000-0000000000a3', 'a6000000-0000-0000-0000-00000000000a',
   'a6d00000-0000-0000-0000-0000000000a1', null, 'renovacion', 'Programa A',
   null, 'completo', 1, 80, 'pendiente', 'plink_A3');

set local session_replication_role = 'origin';

-- Registro y cerrojo -------------------------------------------------------------------

select is(
  public.stripe_event_claim('a6000000-0000-0000-0000-00000000000a', 'evt_lock', 'checkout.session.completed')->>'state',
  'claimed', 'un evento nuevo se registra y se toma');

select is(
  public.stripe_event_claim('a6000000-0000-0000-0000-00000000000a', 'evt_lock', 'checkout.session.completed')->>'state',
  'busy', 'una segunda entrega simultánea del mismo evento no entra');

select is(
  public.stripe_event_claim('a6000000-0000-0000-0000-00000000000b', 'evt_lock', 'checkout.session.completed')->>'state',
  'claimed', 'el mismo id de evento en otro negocio es otro evento');

-- si el proceso muere con el cerrojo puesto, caduca y el reintento entra
update public.stripe_events set locked_until = now() - interval '1 minute'
 where account_id = 'a6000000-0000-0000-0000-00000000000a' and event_id = 'evt_lock';
select is(
  public.stripe_event_claim('a6000000-0000-0000-0000-00000000000a', 'evt_lock', 'checkout.session.completed')->>'attempts',
  '2', 'un cerrojo caducado se puede volver a tomar');

update public.stripe_events set processed_at = now()
 where account_id = 'a6000000-0000-0000-0000-00000000000a' and event_id = 'evt_lock';
select is(
  public.stripe_event_claim('a6000000-0000-0000-0000-00000000000a', 'evt_lock', 'checkout.session.completed')->>'state',
  'processed', 'un evento ya procesado no se vuelve a procesar');

select throws_ok(
  $$ select public.stripe_apply_checkout_paid('a6000000-0000-0000-0000-00000000000a', 'evt_nunca',
       'a6f00000-0000-0000-0000-0000000000a1', 10000, 'eur', 'plink_A1', null) $$,
  'P0001',
  'Evento de Stripe evt_nunca sin registrar en el negocio a6000000-0000-0000-0000-00000000000a',
  'sin registrar el evento no se aplica nada');

-- §4: una firma de A no toca pagos de B ---------------------------------------------------

do $$ begin
  perform public.stripe_event_claim('a6000000-0000-0000-0000-00000000000a', 'evt_cruce', 'checkout.session.completed');
end $$;

select is(
  public.stripe_apply_checkout_paid('a6000000-0000-0000-0000-00000000000a', 'evt_cruce',
    'a6f00000-0000-0000-0000-0000000000b1', 5000, 'eur', 'plink_B1', null)->>'outcome',
  'payment_not_found', 'un evento de A con el payment_id de B no encuentra el pago');

select is(
  (select status from public.payments where id = 'a6f00000-0000-0000-0000-0000000000b1'),
  'pendiente', 'y el pago de B sigue pendiente');

-- Renovación en A: se aplica una sola vez ------------------------------------------------

do $$ begin
  perform public.stripe_event_claim('a6000000-0000-0000-0000-00000000000a', 'evt_ren', 'checkout.session.completed');
end $$;

select is(
  public.stripe_apply_checkout_paid('a6000000-0000-0000-0000-00000000000a', 'evt_ren',
    'a6f00000-0000-0000-0000-0000000000a1', 10000, 'eur', 'plink_A1', 'sub_A')->>'outcome',
  'renewal', 'la renovación de A se aplica');

select is(
  (select status from public.payments where id = 'a6f00000-0000-0000-0000-0000000000a1'),
  'pagado', 'el pago queda pagado');

select is(
  (select amount_paid from public.clients where id = 'a6d00000-0000-0000-0000-0000000000a1'),
  100.00::numeric, 'al cliente se le suma el importe');

select is(
  (select period_end from public.clients where id = 'a6d00000-0000-0000-0000-0000000000a1'),
  ((current_date + 10) + interval '3 months')::date, 'y se le alarga el periodo desde su fin');

select is(
  (select count(*)::int from public.notifications
    where title = 'Renovación pagada 🎉' and account_id = 'a6000000-0000-0000-0000-00000000000a'
      and user_id = 'a6a00000-0000-0000-0000-00000000000a'),
  1, 'avisa al admin de A');

select is(
  (select count(*)::int from public.notifications
    where user_id = 'a6a00000-0000-0000-0000-00000000000b'),
  0, 'y a nadie de B');

select is(
  (select db_result->>'paid_installments' from public.stripe_events
    where account_id = 'a6000000-0000-0000-0000-00000000000a' and event_id = 'evt_ren'),
  '1', 'devuelve los plazos pagados para decidir si se cancela la suscripción');

-- §9: el reintento del mismo evento devuelve lo guardado y no suma otra vez
select is(
  public.stripe_apply_checkout_paid('a6000000-0000-0000-0000-00000000000a', 'evt_ren',
    'a6f00000-0000-0000-0000-0000000000a1', 10000, 'eur', 'plink_A1', 'sub_A')->>'outcome',
  'renewal', 'reaplicar el mismo evento devuelve el resultado guardado');

select is(
  (select amount_paid from public.clients where id = 'a6d00000-0000-0000-0000-0000000000a1'),
  100.00::numeric, 'sin sumar el importe dos veces');

do $$ begin
  perform public.stripe_event_claim('a6000000-0000-0000-0000-00000000000a', 'evt_ren_2', 'checkout.session.async_payment_succeeded');
end $$;

select is(
  public.stripe_apply_checkout_paid('a6000000-0000-0000-0000-00000000000a', 'evt_ren_2',
    'a6f00000-0000-0000-0000-0000000000a1', 10000, 'eur', 'plink_A1', 'sub_A')->>'outcome',
  'already_paid', 'otro evento del mismo pago no lo cobra otra vez');

-- Importe que no cuadra: no se marca ------------------------------------------------------

do $$ begin
  perform public.stripe_event_claim('a6000000-0000-0000-0000-00000000000a', 'evt_mal', 'checkout.session.completed');
end $$;

select is(
  public.stripe_apply_checkout_paid('a6000000-0000-0000-0000-00000000000a', 'evt_mal',
    'a6f00000-0000-0000-0000-0000000000a3', 100, 'eur', 'plink_A3', null)->>'outcome',
  'mismatch', 'un importe distinto del esperado no se acepta');

select is(
  (select status from public.payments where id = 'a6f00000-0000-0000-0000-0000000000a3'),
  'pendiente', 'y el pago sigue pendiente');

-- Venta a un lead: lo convierte en cliente -----------------------------------------------

do $$ begin
  perform public.stripe_event_claim('a6000000-0000-0000-0000-00000000000a', 'evt_venta', 'checkout.session.completed');
end $$;

select is(
  public.stripe_apply_checkout_paid('a6000000-0000-0000-0000-00000000000a', 'evt_venta',
    'a6f00000-0000-0000-0000-0000000000a2', 20000, 'eur', 'plink_cualquiera', null)->>'outcome',
  'sale', 'la venta se aplica');

select is(
  (select status::text from public.leads where id = 'a6e00000-0000-0000-0000-0000000000a1'),
  'vendido', 'el lead queda vendido');

select is(
  (select amount_paid from public.clients
    where lead_id = 'a6e00000-0000-0000-0000-0000000000a1'
      and account_id = 'a6000000-0000-0000-0000-00000000000a'),
  200.00::numeric, 'y el cliente que crea el trigger recibe el importe');

-- invoice.paid ----------------------------------------------------------------------------

do $$ begin
  perform public.stripe_event_claim('a6000000-0000-0000-0000-00000000000a', 'evt_inv_cruce', 'invoice.paid');
end $$;

select is(
  public.stripe_apply_invoice_paid('a6000000-0000-0000-0000-00000000000a', 'evt_inv_cruce',
    'in_B1', 'sub_B', 5000, 'eur')->>'outcome',
  'client_not_found', 'un evento de A con la suscripción de B no encuentra al cliente');

select is(
  (select count(*)::int from public.payments where stripe_invoice_id = 'in_B1'),
  0, 'y no registra ningún cobro');

do $$ begin
  perform public.stripe_event_claim('a6000000-0000-0000-0000-00000000000a', 'evt_inv', 'invoice.paid');
end $$;

select is(
  public.stripe_apply_invoice_paid('a6000000-0000-0000-0000-00000000000a', 'evt_inv',
    'in_A1', 'sub_A', 10000, 'eur')->>'outcome',
  'installment_recorded', 'el plazo de A se registra');

select is(
  (select amount_paid from public.clients where id = 'a6d00000-0000-0000-0000-0000000000a1'),
  200.00::numeric, 'y se suma al cliente');

select ok(
  (select payment_failed_at is null from public.clients where id = 'a6d00000-0000-0000-0000-0000000000a1')
  and not exists (select 1 from public.payment_failures
                   where client_id = 'a6d00000-0000-0000-0000-0000000000a1' and resolved_at is null),
  'un cobro correcto cierra el impago abierto');

select is(
  public.stripe_apply_invoice_paid('a6000000-0000-0000-0000-00000000000a', 'evt_inv',
    'in_A1', 'sub_A', 10000, 'eur')->>'paid_installments',
  '2', 'reaplicar devuelve lo guardado: dos plazos pagados');

select is(
  (select count(*)::int from public.payments where stripe_invoice_id = 'in_A1'),
  1, 'sin registrar la factura dos veces');

-- invoice.payment_failed y customer.subscription.updated ----------------------------------

do $$ begin
  perform public.stripe_event_claim('a6000000-0000-0000-0000-00000000000a', 'evt_fallo_cruce', 'invoice.payment_failed');
  perform public.stripe_event_claim('a6000000-0000-0000-0000-00000000000a', 'evt_mora_cruce', 'customer.subscription.updated');
  perform public.stripe_event_claim('a6000000-0000-0000-0000-00000000000a', 'evt_fallo', 'invoice.payment_failed');
end $$;

select is(
  public.stripe_apply_invoice_failed('a6000000-0000-0000-0000-00000000000a', 'evt_fallo_cruce',
    'in_B2', 'sub_B', 1, 5000, '', null)->>'outcome',
  'client_not_found', 'un fallo de cobro firmado por A no marca al cliente de B');

select is(
  public.stripe_apply_subscription_delinquent('a6000000-0000-0000-0000-00000000000a', 'evt_mora_cruce',
    'sub_B', 'past_due')->>'outcome',
  'client_not_found', 'ni una suscripción en mora de B');

select is(
  (select payment_failed_at from public.clients where id = 'a6d00000-0000-0000-0000-0000000000b1'),
  null, 'el cliente de B sigue sin impago');

select is(
  public.stripe_apply_invoice_failed('a6000000-0000-0000-0000-00000000000a', 'evt_fallo',
    'in_A2', 'sub_A', 1, 10000, 'https://invoice.stripe.com/x', null)->>'outcome',
  'failure_recorded', 'el fallo de cobro de A se registra');

select is(
  (select count(*)::int from public.payment_failures
    where stripe_invoice_id = 'in_A2' and account_id = 'a6000000-0000-0000-0000-00000000000a'),
  1, 'con su fila en payment_failures');

-- Desde la API: nada -------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"a6a00000-0000-0000-0000-00000000000a","account_id":"a6000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select throws_ok(
  $$ select count(*) from public.stripe_events $$,
  '42501', 'permission denied for table stripe_events',
  'un admin no lee stripe_events desde la API');

select throws_ok(
  $$ select public.stripe_event_claim('a6000000-0000-0000-0000-00000000000a', 'evt_api', 'x') $$,
  '42501', 'permission denied for function stripe_event_claim',
  'ni registra eventos');

select * from finish();
rollback;
