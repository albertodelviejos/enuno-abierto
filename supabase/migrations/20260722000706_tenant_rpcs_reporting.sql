-- Multi-tenant Fase 1 — RPCs tenant-aware (lote 2: reporting/gestión recreados en 024)
-- Estos RPCs son security definer → saltan RLS → sus escaneos veían TODOS los tenants.
-- Se filtra cada escaneo por account_id. Ver docs/AUDIT-RPCS-MULTITENANT.md.
-- SAFE sin tocar: commercial_metrics (invoker), complete_my_session, my_week_messages,
-- update_my_profile, deactivate_assignment, assign_program (delegan en can_manage_client/
-- my_client_id, ya tenant-aware en 704).

-- member_sales ----------------------------------------------------------------
create or replace function public.member_sales(p_user uuid, p_year integer, p_month integer)
 returns numeric language sql stable security definer set search_path to ''
as $function$
  select coalesce(sum(p.amount), 0)
  from public.payments p
  where p.status = 'pagado'
    and p.account_id = public.current_account_id()
    and p.paid_at >= make_date(p_year, p_month, 1)
    and p.paid_at < make_date(p_year, p_month, 1) + interval '1 month'
    and (
      exists (select 1 from public.appointments a
              where a.lead_id = p.lead_id and a.closer_id = p_user)
      or exists (select 1 from public.clients pa
                 where pa.id = p.client_id and pa.coach_id = p_user)
    )
$function$;

-- group_stats -----------------------------------------------------------------
create or replace function public.group_stats(p_from date, p_to date)
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  select case when public.my_role() is null then null else jsonb_build_object(
    'avg_rpe', (select round(avg(rpe), 1) from public.client_sessions
      where status = 'completada' and date between p_from and p_to and rpe is not null
        and account_id = public.current_account_id()),
    'avg_pain', (select round(avg(pain), 1) from public.client_sessions
      where status = 'completada' and date between p_from and p_to and pain is not null
        and account_id = public.current_account_id()),
    'completadas', (select count(*) from public.client_sessions
      where status = 'completada' and date between p_from and p_to
        and account_id = public.current_account_id()),
    'leaderboard', (
      select coalesce(jsonb_agg(row order by (row->>'completadas')::int desc), '[]'::jsonb)
      from (
        select jsonb_build_object('nombre', pa.full_name, 'completadas', count(*)) as row
        from public.client_sessions ps
        join public.clients pa on pa.id = ps.client_id
        where ps.status = 'completada' and ps.date between p_from and p_to
          and ps.account_id = public.current_account_id()
        group by pa.id, pa.full_name
        order by count(*) desc
        limit 10
      ) t
    )
  ) end
$function$;

-- register_vacation: guard de que p_user es del tenant + filtro de clientes ------
create or replace function public.register_vacation(p_user uuid, p_start date, p_end date)
 returns integer language plpgsql security definer set search_path to ''
as $function$
declare
  v_moved int;
begin
  if public.my_role() <> 'admin' then
    raise exception 'No autorizado';
  end if;
  if not exists (
    select 1 from public.profiles where id = p_user and account_id = public.current_account_id()
  ) then
    raise exception 'No autorizado';
  end if;
  insert into public.vacations (user_id, start_date, end_date)
  values (p_user, p_start, p_end);
  update public.client_sessions
  set date = date + 7
  where status = 'pendiente'
    and date >= p_start
    and client_id in (
      select id from public.clients
      where coach_id = p_user and status = 'activo'
        and account_id = public.current_account_id()
    );
  get diagnostics v_moved = row_count;
  return v_moved;
end;
$function$;

-- create_invoice: guard de tenant en pago/cliente + seq por account + landing por account
-- OJO: si se invoca desde el webhook de Stripe (service_role) current_account_id() es NULL
-- → fallará. El webhook debe resolver el account y usar una variante con p_account, o
-- fijar el contexto. Ver AUDIT §D. La ruta interactiva (página de facturas) queda correcta.
create or replace function public.create_invoice(p_payment uuid)
 returns uuid language plpgsql security definer set search_path to ''
as $function$
declare
  v_pay record;
  v_client record;
  v_invoice uuid;
  v_year int := extract(year from current_date)::int;
  v_seq int;
begin
  if public.my_role() not in ('admin', 'comercial') then
    raise exception 'No autorizado';
  end if;

  select id into v_invoice from public.invoices where payment_id = p_payment;
  if found then
    return v_invoice;
  end if;

  select * into v_pay from public.payments
  where id = p_payment and status = 'pagado'
    and account_id = public.current_account_id();
  if not found then
    raise exception 'El pago no existe o no está pagado';
  end if;

  select * into v_client from public.clients
  where (id = v_pay.client_id
         or (v_pay.lead_id is not null and lead_id = v_pay.lead_id))
    and account_id = public.current_account_id()
  limit 1;
  if not found then
    raise exception 'Sin cliente asociado al pago';
  end if;

  select coalesce(max(seq), 0) + 1 into v_seq from public.invoices
  where year = v_year and account_id = public.current_account_id();

  insert into public.invoices (year, seq, payment_id, client_id, concept, total, seller, buyer)
  values (
    v_year, v_seq, p_payment, v_client.id,
    v_pay.program || ' — ' || v_pay.months || ' meses',
    v_pay.amount,
    coalesce((select data->'company' from public.landing_config
              where account_id = public.current_account_id()), '{}'::jsonb),
    jsonb_build_object(
      'name', coalesce(nullif(v_client.tax_name, ''), v_client.full_name),
      'nif', v_client.tax_id,
      'address', v_client.tax_address,
      'email', v_client.email
    )
  ) returning id into v_invoice;

  return v_invoice;
end;
$function$;

-- handle_lead_sold: el cliente hereda account_id del lead (robusto si lo dispara el
-- webhook con service_role); notifica solo a los admins de ESE account.
create or replace function public.handle_lead_sold()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if new.status = 'vendido' and old.status is distinct from 'vendido'
     and not exists (select 1 from public.clients where lead_id = new.id) then
    insert into public.clients (lead_id, account_id, full_name, email, phone, instagram)
    values (new.id, new.account_id, new.full_name, new.email, new.phone, new.instagram);

    insert into public.notifications (user_id, account_id, title, body, link)
    select p.id, new.account_id, 'Nuevo cliente por asignar', new.full_name, '/clientes'
    from public.profiles p
    where p.role = 'admin' and p.account_id = new.account_id;
  end if;
  return new;
end;
$function$;

-- business_kpis: filtrar TODOS los escaneos (payments, expenses, team_invoices, clients,
-- profiles) por account_id.
create or replace function public.business_kpis(p_from timestamptz, p_to timestamptz)
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
declare
  v_fact numeric; v_fact_ventas numeric; v_gastos numeric; v_adq numeric;
  v_altas int; v_activos int;
  v_logradas int; v_perdidas int; v_pendientes int;
  v_ltv numeric; v_cac numeric;
begin
  if public.my_role() <> 'admin' then
    return null;
  end if;

  select coalesce(sum(amount), 0) into v_fact from public.payments
  where status = 'pagado' and paid_at >= p_from and paid_at < p_to
    and account_id = public.current_account_id();

  select coalesce(sum(amount), 0), count(*) into v_fact_ventas, v_altas
  from public.payments
  where status = 'pagado' and kind = 'venta' and paid_at >= p_from and paid_at < p_to
    and account_id = public.current_account_id();

  select
    coalesce((select sum(amount) from public.expenses
      where date >= p_from::date and date < p_to::date
        and account_id = public.current_account_id()), 0)
    + coalesce((select sum(base + commission) from public.team_invoices
      where status = 'pagada'
        and account_id = public.current_account_id()
        and make_date(year, month, 1) >= date_trunc('month', p_from)::date
        and make_date(year, month, 1) < p_to::date), 0)
  into v_gastos;

  select
    coalesce((select sum(amount) from public.expenses
      where category = 'ads' and date >= p_from::date and date < p_to::date
        and account_id = public.current_account_id()), 0)
    + coalesce((select sum(base + commission) from public.team_invoices
      where status = 'pagada'
        and account_id = public.current_account_id()
        and make_date(year, month, 1) >= date_trunc('month', p_from)::date
        and make_date(year, month, 1) < p_to::date), 0)
  into v_adq;

  select count(*) into v_activos from public.clients
  where status = 'activo' and account_id = public.current_account_id();

  select count(*) into v_logradas from public.payments
  where status = 'pagado' and kind = 'renovacion' and paid_at >= p_from and paid_at < p_to
    and account_id = public.current_account_id();

  select count(*) into v_perdidas from public.clients
  where period_end >= p_from::date and period_end < p_to::date and period_end < current_date
    and account_id = public.current_account_id();

  select count(*) into v_pendientes from public.clients
  where period_end >= p_from::date and period_end < p_to::date and period_end >= current_date
    and account_id = public.current_account_id();

  select coalesce(avg(total), 0) into v_ltv from (
    select sum(p.amount) as total
    from public.payments p
    join public.clients pa on pa.id = p.client_id
      or (p.lead_id is not null and pa.lead_id = p.lead_id)
    where p.status = 'pagado'
      and p.account_id = public.current_account_id()
    group by pa.id
  ) t;

  v_cac := case when v_altas > 0 then round(v_adq / v_altas, 2) end;

  return jsonb_build_object(
    'facturacion', v_fact,
    'gastos', v_gastos,
    'beneficio', v_fact - v_gastos,
    'margen', case when v_fact > 0 then round((v_fact - v_gastos) / v_fact * 100, 1) end,
    'altas', v_altas,
    'ticket_medio', case when v_altas > 0 then round(v_fact_ventas / v_altas, 2) end,
    'cac', v_cac,
    'clientes_activos', v_activos,
    'renov_logradas', v_logradas,
    'renov_perdidas', v_perdidas,
    'renov_pendientes', v_pendientes,
    'tasa_renovacion', case when v_logradas + v_perdidas > 0
      then round(v_logradas::numeric / (v_logradas + v_perdidas) * 100, 1) end,
    'ltv', round(v_ltv, 2),
    'ltv_cac', case when v_cac > 0 and v_ltv > 0 then round(v_ltv / v_cac, 1) end,
    'por_coach', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'nombre', pr.full_name,
        'pendientes', (select count(*) from public.clients x
          where x.coach_id = pr.id and x.account_id = public.current_account_id()
            and x.period_end >= p_from::date
            and x.period_end < p_to::date and x.period_end >= current_date),
        'logradas', (select count(*) from public.payments py
          join public.clients x on x.id = py.client_id
          where x.coach_id = pr.id and py.account_id = public.current_account_id()
            and py.kind = 'renovacion' and py.status = 'pagado'
            and py.paid_at >= p_from and py.paid_at < p_to),
        'perdidas', (select count(*) from public.clients x
          where x.coach_id = pr.id and x.account_id = public.current_account_id()
            and x.period_end >= p_from::date
            and x.period_end < p_to::date and x.period_end < current_date)
      ) order by pr.full_name), '[]'::jsonb)
      from public.profiles pr
      where pr.role = 'coach' and pr.active
        and pr.account_id = public.current_account_id()
    )
  );
end;
$function$;
