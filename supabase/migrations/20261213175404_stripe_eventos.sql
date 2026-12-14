-- Stripe: registro de eventos y efectos atómicos del webhook
-- docs/AUDITORIA-2026-09-08.md §4, §8, §9 y §15; docs/AUDITORIA-2026-12-13.md A15.
--
-- Aplicada en producción el 13-dic-2026, 17:54 UTC. Va ANTES que la web que la usa (src/lib/billing). Si la web llega
-- primero, el webhook responde 500 porque no encuentra estas funciones y Stripe
-- reintenta durante días: el desfase retrasa cobros, no los pierde.
--
-- Qué añade:
--   1. stripe_events: una fila por (negocio, evento de Stripe). Hace de idempotencia (un
--      evento procesado no repite efectos), de cerrojo entre dos entregas simultáneas del
--      mismo evento (locked_until) y de rastro para revisar a mano (last_error, outcome).
--   2. Una función por tipo de evento que aplica TODOS sus efectos de base de datos en
--      una sola transacción y guarda el resultado en stripe_events.db_result, también en
--      la misma transacción. O se aplica todo o nada; y si ya se aplicó, devuelve lo
--      guardado sin volver a sumar el importe ni alargar el periodo (§9).
--   3. Todas reciben el account cuya firma se verificó y filtran por él cada lectura y
--      escritura: el pago o la suscripción de otro negocio, sencillamente, no existen (§4).
--
-- Son security invoker y solo las ejecuta service_role (el webhook): ni anon ni
-- authenticated. App Flutter: no cambia ninguna RPC ni columna que use; solo añade.
--
-- Comprobar después de aplicar (solo lectura):
--   select proname, has_function_privilege('authenticated', oid, 'execute')
--     from pg_proc where proname like 'stripe\_%';         → todo false
--   select count(*) from public.stripe_events;              → 0


-- 1. Registro de eventos --------------------------------------------------------------
create table public.stripe_events (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  event_id text not null check (event_id <> ''),
  type text not null default '',
  received_at timestamptz not null default now(),
  attempts int not null default 0,
  -- cerrojo de la entrega en curso; caduca solo si el proceso muere a medias
  locked_until timestamptz,
  -- resultado de la función stripe_apply_* (se escribe en su misma transacción)
  db_result jsonb,
  -- pasos fuera de la base ya hechos: 'settle', 'settle_aviso', 'email'
  steps text[] not null default '{}',
  outcome text,
  processed_at timestamptz,
  last_error text,
  -- el id de evento es único por cuenta de Stripe, y cada negocio tiene la suya
  constraint stripe_events_account_event unique (account_id, event_id)
);

-- los que se quedaron sin procesar, para revisarlos a mano
create index stripe_events_pendientes
  on public.stripe_events (received_at) where processed_at is null;

alter table public.stripe_events enable row level security;

-- Mismo patrón que el resto de tablas de tenant (lo exige el meta-test 00). Sin policies
-- permissive: solo la usa el webhook con service role.
create policy tenant_isolation on public.stripe_events
  as restrictive for all to authenticated
  using (account_id = public.current_account_id());

create trigger set_account_id
  before insert on public.stripe_events
  for each row execute function public.set_account_id_default();

revoke all on table public.stripe_events from anon, authenticated;
grant all on table public.stripe_events to service_role;


-- 2. Registrar y tomar un evento ---------------------------------------------------------
-- state: 'claimed' (procesa tú), 'processed' (ya está), 'busy' (otra entrega lo tiene).
create or replace function public.stripe_event_claim(
  p_account uuid,
  p_event_id text,
  p_type text)
returns jsonb
language plpgsql
set search_path to ''
as $function$
declare
  v_ev public.stripe_events;
begin
  if p_account is null or coalesce(p_event_id, '') = '' then
    raise exception 'stripe_event_claim: faltan el negocio o el evento';
  end if;

  insert into public.stripe_events (account_id, event_id, type)
  values (p_account, p_event_id, coalesce(p_type, ''))
  on conflict (account_id, event_id) do nothing;

  -- FOR UPDATE: dos entregas a la vez se ponen en fila aquí; la segunda ve el cerrojo
  -- que ha puesto la primera
  select * into v_ev
    from public.stripe_events
   where account_id = p_account and event_id = p_event_id
   for update;

  if v_ev.processed_at is not null then
    return jsonb_build_object('state', 'processed');
  end if;
  if v_ev.locked_until is not null and v_ev.locked_until > now() then
    return jsonb_build_object('state', 'busy');
  end if;

  update public.stripe_events
     set locked_until = now() + interval '5 minutes',
         attempts = attempts + 1
   where id = v_ev.id;

  return jsonb_build_object(
    'state', 'claimed',
    'attempts', v_ev.attempts + 1,
    'steps', to_jsonb(v_ev.steps));
end;
$function$;


-- Bloquea la fila del evento dentro de la transacción de quien llama. Sin registro previo
-- no se aplica nada: el registro es lo que hace idempotente el resto.
create or replace function public.stripe_event_lock(p_account uuid, p_event_id text)
returns public.stripe_events
language plpgsql
set search_path to ''
as $function$
declare
  v_ev public.stripe_events;
begin
  select * into v_ev
    from public.stripe_events
   where account_id = p_account and event_id = p_event_id
   for update;
  if not found then
    raise exception 'Evento de Stripe % sin registrar en el negocio %', p_event_id, p_account;
  end if;
  return v_ev;
end;
$function$;


-- 3. Ayudas -------------------------------------------------------------------------------
-- Avisa a los admins del negocio y al coach del cliente (si lo hay), solo de ese negocio.
create or replace function public.stripe_notify_team(
  p_account uuid,
  p_coach uuid,
  p_title text,
  p_body text,
  p_link text)
returns void
language sql
set search_path to ''
as $function$
  insert into public.notifications (account_id, user_id, title, body, link)
  select p_account, p.id, p_title, p_body, p_link
    from public.profiles p
   where p.account_id = p_account
     and (p.role = 'admin' or (p.role = 'coach' and p.id = p_coach));
$function$;

-- Plazos del programa y cuántos lleva pagados el cliente (incluye la venta inicial, que
-- cuelga del lead porque el cliente aún no existía). Con esto la web decide si cancela
-- la suscripción. Mismo criterio que antes (§10 de septiembre sigue abierto).
create or replace function public.stripe_plan_progress(
  p_account uuid,
  p_client uuid,
  p_plan uuid)
returns jsonb
language sql
set search_path to ''
as $function$
  select jsonb_build_object(
    'installments',
      (select pl.installments
         from public.plans pl
        where pl.id = p_plan and pl.account_id = p_account),
    'paid_installments',
      (select count(*)
         from public.payments py
         join public.clients c on c.id = p_client and c.account_id = p_account
        where py.account_id = p_account
          and py.status = 'pagado'
          and py.payment_mode = 'fraccionado'
          and py.plan_id = p_plan
          and (py.client_id = c.id
               or (c.lead_id is not null and py.lead_id = c.lead_id))));
$function$;


-- 4. checkout.session.completed: primer pago (venta o renovación) ------------------------
-- outcome: payment_not_found | already_paid | mismatch | renewal | renewal_client_not_found
--          | sale | paid
create or replace function public.stripe_apply_checkout_paid(
  p_account uuid,
  p_event_id text,
  p_payment uuid,
  p_amount_cents bigint,
  p_currency text,
  p_payment_link text,
  p_subscription text)
returns jsonb
language plpgsql
set search_path to ''
as $function$
declare
  v_ev public.stripe_events;
  v_pay public.payments;
  v_client public.clients;
  v_result jsonb;
begin
  select * into v_ev from public.stripe_event_lock(p_account, p_event_id);
  if v_ev.db_result is not null then
    return v_ev.db_result;
  end if;

  -- §4: el pago se busca dentro del negocio que firmó el evento
  select * into v_pay
    from public.payments
   where id = p_payment and account_id = p_account
   for update;

  if not found then
    v_result := jsonb_build_object('outcome', 'payment_not_found');

  elsif v_pay.status = 'pagado' then
    v_result := jsonb_build_object('outcome', 'already_paid');

  -- importe, moneda y enlace tienen que ser los del pago que se creó. Si no cuadran, no
  -- se marca nada: lo revisa una persona.
  elsif p_amount_cents is distinct from round(v_pay.amount * 100)::bigint
     or lower(coalesce(p_currency, '')) <> 'eur'
     or (v_pay.stripe_payment_link <> ''
         and p_payment_link is distinct from v_pay.stripe_payment_link) then
    perform public.stripe_notify_team(
      p_account, null,
      'Pago de Stripe que no cuadra ⚠️',
      format('%s: Stripe confirma %s %s por el enlace %s y se esperaban %s EUR por el enlace %s. No se ha marcado como pagado; revísalo en Stripe.',
             v_pay.program,
             coalesce(round(p_amount_cents / 100.0, 2)::text, '?'),
             upper(coalesce(p_currency, '?')),
             coalesce(p_payment_link, '?'),
             v_pay.amount,
             v_pay.stripe_payment_link),
      case when v_pay.client_id is not null then '/clientes/' || v_pay.client_id
           when v_pay.lead_id is not null then '/leads/' || v_pay.lead_id
           else '/clientes' end);
    v_result := jsonb_build_object('outcome', 'mismatch');

  else
    update public.payments
       set status = 'pagado', paid_at = now()
     where id = v_pay.id;

    if v_pay.kind = 'renovacion' and v_pay.client_id is not null then
      select * into v_client
        from public.clients
       where id = v_pay.client_id and account_id = p_account
       for update;
      if found then
        update public.clients
           set program = v_pay.program,
               plan_id = v_pay.plan_id,
               payment_mode = v_pay.payment_mode,
               amount_paid = coalesce(amount_paid, 0) + v_pay.amount,
               -- se alarga desde el fin actual, o desde hoy si ya venció
               period_end = (greatest(coalesce(period_end, current_date), current_date)
                             + make_interval(months => v_pay.months))::date,
               -- renovación explícita: descongela si estaba pausado
               status = 'activo',
               paused_until = null,
               stripe_subscription_id = coalesce(p_subscription, stripe_subscription_id)
         where id = v_client.id;
        perform public.stripe_notify_team(
          p_account, v_client.coach_id,
          'Renovación pagada 🎉',
          format('%s — %s (%s meses)', v_client.full_name, v_pay.program, v_pay.months),
          '/clientes/' || v_client.id);
        v_result := jsonb_build_object('outcome', 'renewal');
      else
        -- un pago creado antes de §5 podía apuntar al cliente de otro negocio: no se toca
        v_result := jsonb_build_object('outcome', 'renewal_client_not_found');
      end if;

    elsif v_pay.lead_id is not null then
      -- lead vendido -> el trigger handle_lead_sold crea el cliente "por asignar"
      update public.leads
         set status = 'vendido'
       where id = v_pay.lead_id and account_id = p_account;
      update public.clients
         set program = v_pay.program,
             plan_id = v_pay.plan_id,
             payment_mode = v_pay.payment_mode,
             amount_paid = v_pay.amount,
             period_start = current_date,
             period_end = (current_date + make_interval(months => v_pay.months))::date,
             stripe_subscription_id = coalesce(p_subscription, stripe_subscription_id)
       where lead_id = v_pay.lead_id and account_id = p_account;
      select * into v_client
        from public.clients
       where lead_id = v_pay.lead_id and account_id = p_account
       order by created_at
       limit 1;
      v_result := jsonb_build_object('outcome', 'sale');

    else
      v_result := jsonb_build_object('outcome', 'paid');
    end if;

    v_result := v_result
      || jsonb_build_object(
           'client_id', v_client.id,
           'coach_id', v_client.coach_id,
           'full_name', v_client.full_name,
           'subscription_id', p_subscription)
      || public.stripe_plan_progress(p_account, v_client.id, v_pay.plan_id);
  end if;

  update public.stripe_events set db_result = v_result where id = v_ev.id;
  return v_result;
end;
$function$;


-- 5. invoice.paid: plazos posteriores al primero ------------------------------------------
-- outcome: client_not_found | invoice_already_recorded | mismatch | installment_recorded
create or replace function public.stripe_apply_invoice_paid(
  p_account uuid,
  p_event_id text,
  p_invoice text,
  p_subscription text,
  p_amount_cents bigint,
  p_currency text)
returns jsonb
language plpgsql
set search_path to ''
as $function$
declare
  v_ev public.stripe_events;
  v_client public.clients;
  v_plan public.plans;
  v_amount numeric(10, 2);
  v_coverage int := 1;
  v_result jsonb;
begin
  select * into v_ev from public.stripe_event_lock(p_account, p_event_id);
  if v_ev.db_result is not null then
    return v_ev.db_result;
  end if;

  select * into v_client
    from public.clients
   where account_id = p_account and stripe_subscription_id = p_subscription
   order by created_at
   limit 1
   for update;

  if not found then
    v_result := jsonb_build_object('outcome', 'client_not_found');

  -- otra entrega de la misma factura ya la registró (el unique de stripe_invoice_id es
  -- global: si es de otro negocio, tampoco se toca)
  elsif exists (select 1 from public.payments where stripe_invoice_id = p_invoice) then
    v_result := jsonb_build_object('outcome', 'invoice_already_recorded');

  elsif lower(coalesce(p_currency, '')) <> 'eur' or coalesce(p_amount_cents, 0) <= 0 then
    perform public.stripe_notify_team(
      p_account, null,
      'Plazo de Stripe que no cuadra ⚠️',
      format('%s — factura %s cobrada por %s %s. No se ha registrado; revísala en Stripe.',
             v_client.full_name, p_invoice,
             coalesce(round(p_amount_cents / 100.0, 2)::text, '?'),
             upper(coalesce(p_currency, '?'))),
      '/clientes/' || v_client.id);
    v_result := jsonb_build_object('outcome', 'mismatch');

  else
    v_amount := round(p_amount_cents / 100.0, 2);
    if v_client.plan_id is not null then
      select * into v_plan
        from public.plans
       where id = v_client.plan_id and account_id = p_account;
      -- meses que cubre cada plazo: duración del programa / nº de plazos
      if found and coalesce(v_plan.installments, 0) > 0 then
        v_coverage := greatest(1, round(v_plan.months::numeric / v_plan.installments)::int);
      end if;
    end if;

    insert into public.payments (
      account_id, client_id, kind, program, plan_id, payment_mode,
      months, amount, status, paid_at, stripe_invoice_id)
    values (
      p_account, v_client.id, 'renovacion', v_client.program, v_client.plan_id, 'fraccionado',
      v_coverage, v_amount, 'pagado', now(), p_invoice);

    update public.clients
       set amount_paid = coalesce(amount_paid, 0) + v_amount,
           period_end = (greatest(coalesce(period_end, current_date), current_date)
                         + make_interval(months => v_coverage))::date,
           -- un plazo automático no descongela a un cliente pausado
           status = case when status = 'pausado' then status else 'activo' end,
           -- RET-02: un cobro correcto resuelve el impago
           payment_failed_at = null
     where id = v_client.id;

    update public.payment_failures
       set resolved_at = now()
     where account_id = p_account and client_id = v_client.id and resolved_at is null;

    perform public.stripe_notify_team(
      p_account, v_client.coach_id,
      'Plazo cobrado 💳',
      format('%s — %s (%s €)', v_client.full_name, v_client.program, v_amount),
      '/clientes/' || v_client.id);

    v_result := jsonb_build_object(
        'outcome', 'installment_recorded',
        'client_id', v_client.id,
        'coach_id', v_client.coach_id,
        'full_name', v_client.full_name,
        'subscription_id', p_subscription)
      || public.stripe_plan_progress(p_account, v_client.id, v_client.plan_id);
  end if;

  update public.stripe_events set db_result = v_result where id = v_ev.id;
  return v_result;
end;
$function$;


-- 6. invoice.payment_failed: Stripe reintentará; el equipo y el cliente se enteran ----------
-- outcome: client_not_found | failure_recorded. El email lo manda la web (paso 'email').
create or replace function public.stripe_apply_invoice_failed(
  p_account uuid,
  p_event_id text,
  p_invoice text,
  p_subscription text,
  p_attempt int,
  p_amount_due_cents bigint,
  p_hosted_url text,
  p_next_retry timestamptz)
returns jsonb
language plpgsql
set search_path to ''
as $function$
declare
  v_ev public.stripe_events;
  v_client public.clients;
  v_result jsonb;
begin
  select * into v_ev from public.stripe_event_lock(p_account, p_event_id);
  if v_ev.db_result is not null then
    return v_ev.db_result;
  end if;

  select * into v_client
    from public.clients
   where account_id = p_account and stripe_subscription_id = p_subscription
   order by created_at
   limit 1
   for update;

  if not found then
    v_result := jsonb_build_object('outcome', 'client_not_found');
  else
    insert into public.payment_failures (
      account_id, client_id, stripe_invoice_id, attempt, amount, hosted_invoice_url, next_retry_at)
    values (
      p_account, v_client.id, p_invoice, greatest(coalesce(p_attempt, 1), 1),
      round(coalesce(p_amount_due_cents, 0) / 100.0, 2),
      coalesce(p_hosted_url, ''), p_next_retry)
    on conflict (stripe_invoice_id, attempt) do nothing;

    update public.clients
       set payment_failed_at = now()
     where id = v_client.id;

    perform public.stripe_notify_team(
      p_account, v_client.coach_id,
      'Plazo fallido ⚠️',
      format('%s — %s: el cobro automático falló; Stripe reintentará',
             v_client.full_name, v_client.program),
      '/clientes/' || v_client.id);

    v_result := jsonb_build_object('outcome', 'failure_recorded', 'client_id', v_client.id);
  end if;

  update public.stripe_events set db_result = v_result where id = v_ev.id;
  return v_result;
end;
$function$;


-- 7. customer.subscription.updated a past_due/unpaid: Stripe agotó los reintentos ---------
-- outcome: client_not_found | delinquent_recorded
create or replace function public.stripe_apply_subscription_delinquent(
  p_account uuid,
  p_event_id text,
  p_subscription text,
  p_status text)
returns jsonb
language plpgsql
set search_path to ''
as $function$
declare
  v_ev public.stripe_events;
  v_client public.clients;
  v_result jsonb;
begin
  select * into v_ev from public.stripe_event_lock(p_account, p_event_id);
  if v_ev.db_result is not null then
    return v_ev.db_result;
  end if;

  select * into v_client
    from public.clients
   where account_id = p_account and stripe_subscription_id = p_subscription
   order by created_at
   limit 1
   for update;

  if not found then
    v_result := jsonb_build_object('outcome', 'client_not_found');
  else
    update public.clients
       set payment_failed_at = now()
     where id = v_client.id;

    perform public.stripe_notify_team(
      p_account, v_client.coach_id,
      'Suscripción en impago 🚨',
      format('%s — %s: la suscripción está en %s; revisa el cobro con el cliente',
             v_client.full_name, v_client.program,
             case when p_status = 'unpaid' then 'impago' else 'mora' end),
      '/clientes/' || v_client.id);

    v_result := jsonb_build_object('outcome', 'delinquent_recorded', 'client_id', v_client.id);
  end if;

  update public.stripe_events set db_result = v_result where id = v_ev.id;
  return v_result;
end;
$function$;


-- 8. Permisos ----------------------------------------------------------------------------
-- Postgres da EXECUTE a PUBLIC al crear una función y Supabase, además, a anon y
-- authenticated por defecto. Estas solo las llama el webhook.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in (
         'stripe_event_claim', 'stripe_event_lock', 'stripe_notify_team',
         'stripe_plan_progress', 'stripe_apply_checkout_paid', 'stripe_apply_invoice_paid',
         'stripe_apply_invoice_failed', 'stripe_apply_subscription_delinquent')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end;
$$;
