-- Multi-tenant Fase 1 — RPCs tenant-aware (lote 1: finanzas + cron + difusiones)
-- create or replace de las funciones cuyo cuerpo actual (no superado por 024) tengo
-- confirmado. Ver docs/AUDIT-RPCS-MULTITENANT.md. Los RPCs recreados en 024
-- (member_sales, business_kpis, group_stats, register_vacation, create_invoice,
-- handle_lead_sold) van en la 706. Booking público (E) y booking/chat (F) en la 707.
--
-- Nota: evaluate_client_risk queda SAFE (todo va por client_id = c.id y solo hace UPDATE
-- sobre la propia fila del cliente) → no se toca.

-- finance_summary: admin es ahora relativo al tenant → filtrar cada escaneo por account_id.
create or replace function public.finance_summary(p_from date, p_to date)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when public.my_role() <> 'admin' then null else jsonb_build_object(
    'months', (
      select coalesce(jsonb_agg(row order by row->>'month'), '[]'::jsonb) from (
        select jsonb_build_object(
          'month', to_char(m, 'YYYY-MM'),
          'income', coalesce((select sum(amount) from public.payments
            where status = 'pagado' and paid_at >= m and paid_at < m + interval '1 month'
              and account_id = public.current_account_id()), 0),
          'expenses', coalesce((select sum(amount) from public.expenses
            where date >= m and date < m + interval '1 month'
              and account_id = public.current_account_id()), 0)
            + coalesce((select sum(base + commission) from public.team_invoices
            where status = 'pagada' and make_date(year, month, 1) = m
              and account_id = public.current_account_id()), 0)
        ) as row
        from generate_series(date_trunc('month', p_from), date_trunc('month', p_to), '1 month') m
      ) t
    ),
    'by_category', (
      select coalesce(jsonb_object_agg(category, total), '{}'::jsonb) from (
        select category, sum(amount) as total from public.expenses
        where date between p_from and p_to
          and account_id = public.current_account_id() group by category
        union all
        select 'equipo', sum(base + commission) from public.team_invoices
        where status = 'pagada'
          and account_id = public.current_account_id()
          and make_date(year, month, 1) between date_trunc('month', p_from) and p_to
        having sum(base + commission) is not null
      ) c
    )
  ) end
$$;

-- create_team_invoice: guard de que p_user es del tenant + landing_config por account
-- (era un singleton id = 1, ahora hay uno por account).
create or replace function public.create_team_invoice(p_user uuid, p_year int, p_month int)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_terms record;
  v_profile record;
  v_sales numeric;
  v_id uuid;
begin
  if public.my_role() <> 'admin' then
    raise exception 'No autorizado';
  end if;
  if not exists (
    select 1 from public.profiles
    where id = p_user and account_id = public.current_account_id()
  ) then
    raise exception 'No autorizado';
  end if;

  select id into v_id from public.team_invoices
  where user_id = p_user and year = p_year and month = p_month;
  if found then
    return v_id;
  end if;

  select * into v_terms from public.member_terms where user_id = p_user;
  if not found then
    raise exception 'Sin condiciones laborales definidas';
  end if;
  select * into v_profile from public.profiles where id = p_user;

  v_sales := public.member_sales(p_user, p_year, p_month);

  insert into public.team_invoices
    (user_id, year, month, base, sales_total, commission, irpf_pct, seller, buyer)
  values (
    p_user, p_year, p_month,
    v_terms.base_salary,
    v_sales,
    round(v_sales * v_terms.commission_pct / 100, 2),
    v_terms.irpf_pct,
    jsonb_build_object(
      'name', coalesce(nullif(v_terms.tax_name, ''), v_profile.full_name),
      'nif', v_terms.tax_id,
      'address', v_terms.tax_address
    ),
    coalesce((select data->'company' from public.landing_config
              where account_id = public.current_account_id()), '{}'::jsonb)
  ) returning id into v_id;

  return v_id;
end;
$$;

-- evaluate_achievements (cron/service_role): current_account_id() es NULL, así que el
-- trigger auto-stamp dejaría account_id null → filas invisibles. Se estampa explícito
-- desde el cliente en cada insert.
create or replace function public.evaluate_achievements()
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v int;
  total int := 0;
begin
  -- entrenos completados: primero y volumen (10/50/100)
  with counts as (
    select s.client_id, count(*) as n
    from public.client_sessions s
    where s.status = 'completada'
    group by s.client_id
  )
  insert into public.client_achievements (client_id, achievement_id, account_id)
  select c.client_id, a.id, cl.account_id
  from counts c
  join public.clients cl on cl.id = c.client_id
  join (values ('primer_entreno', 1), ('entrenos_10', 10),
               ('entrenos_50', 50), ('entrenos_100', 100)) as a (id, min_n)
    on c.n >= a.min_n
  on conflict do nothing;
  get diagnostics v = row_count;
  total := total + v;

  -- racha: las 4 semanas completas anteriores, todas con >= 1 entreno
  with weeks as (
    select s.client_id, date_trunc('week', s.date)::date as w
    from public.client_sessions s
    where s.status = 'completada' and s.date >= current_date - 42
    group by 1, 2
  )
  insert into public.client_achievements (client_id, achievement_id, account_id)
  select w.client_id, 'racha_4_semanas', cl.account_id
  from weeks w
  join public.clients cl on cl.id = w.client_id
  where w.w in (
    select date_trunc('week', current_date)::date - (k * 7)
    from generate_series(1, 4) k
  )
  group by w.client_id, cl.account_id
  having count(distinct w.w) = 4
  on conflict do nothing;
  get diagnostics v = row_count;
  total := total + v;

  -- check-ins de seguimiento
  with counts as (
    select k.client_id, count(*) as n
    from public.client_checkins k
    group by k.client_id
  )
  insert into public.client_achievements (client_id, achievement_id, account_id)
  select c.client_id, a.id, cl.account_id
  from counts c
  join public.clients cl on cl.id = c.client_id
  join (values ('primer_checkin', 1), ('checkins_10', 10)) as a (id, min_n)
    on c.n >= a.min_n
  on conflict do nothing;
  get diagnostics v = row_count;
  total := total + v;

  -- asistencia a sesiones grupales
  with counts as (
    select b.client_id, count(*) as n
    from public.session_bookings b
    where b.status = 'asistio'
    group by b.client_id
  )
  insert into public.client_achievements (client_id, achievement_id, account_id)
  select c.client_id, a.id, cl.account_id
  from counts c
  join public.clients cl on cl.id = c.client_id
  join (values ('grupales_5', 5), ('grupales_25', 25)) as a (id, min_n)
    on c.n >= a.min_n
  on conflict do nothing;
  get diagnostics v = row_count;
  total := total + v;

  return total;
end;
$$;

-- send_broadcast: la rama my_role()='admin' alcanzaba clientes de TODOS los tenants
-- (definer salta RLS). Se filtra el loop por account. Los inserts de hilos/mensajes/
-- broadcast los estampa el trigger (actor autenticado → su account).
create or replace function public.send_broadcast(
  p_body text,
  p_status public.client_status default 'activo',
  p_plan uuid default null,
  p_program uuid default null
) returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_count int := 0;
  v_thread uuid;
  r record;
begin
  if public.my_role() is null then
    raise exception 'No autorizado';
  end if;
  if coalesce(trim(p_body), '') = '' then
    raise exception 'Mensaje vacío';
  end if;

  for r in
    select c.id from public.clients c
    where c.account_id = public.current_account_id()
      and (p_status is null or c.status = p_status)
      and (p_plan is null or c.plan_id = p_plan)
      and (public.my_role() = 'admin' or c.coach_id = auth.uid())
      and (p_program is null or exists (
        select 1 from public.client_programs cp
        where cp.client_id = c.id and cp.program_id = p_program and cp.active
      ))
  loop
    select id into v_thread from public.chat_threads where client_id = r.id;
    if v_thread is null then
      insert into public.chat_threads (kind, client_id)
      values ('directo', r.id)
      returning id into v_thread;
    end if;
    insert into public.chat_thread_messages (thread_id, author_id, body)
    values (v_thread, auth.uid(), trim(p_body));
    v_count := v_count + 1;
  end loop;

  insert into public.chat_broadcasts (sender_id, body, filters, recipients)
  values (
    auth.uid(),
    trim(p_body),
    jsonb_strip_nulls(jsonb_build_object(
      'status', p_status, 'plan', p_plan, 'program', p_program
    )),
    v_count
  );
  return v_count;
end;
$$;
