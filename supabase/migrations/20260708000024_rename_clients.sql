-- Renombrado patient* -> client* en todo el esquema (adaptación a entrenadores personales).
-- Las funciones se recrean porque sus cuerpos referencian tablas por texto.

-- 1. Tablas
alter table public.patients rename to clients;
alter table public.patient_sessions rename to client_sessions;
alter table public.patient_metrics rename to client_metrics;
alter table public.patient_constraints rename to client_constraints;
alter table public.patient_programs rename to client_programs;

-- 2. Enum
alter type public.patient_status rename to client_status;

-- 3. Columnas patient_id -> client_id
alter table public.client_sessions rename column patient_id to client_id;
alter table public.client_metrics rename column patient_id to client_id;
alter table public.client_constraints rename column patient_id to client_id;
alter table public.client_programs rename column patient_id to client_id;
alter table public.payments rename column patient_id to client_id;
alter table public.form_submissions rename column patient_id to client_id;
alter table public.contracts rename column patient_id to client_id;
alter table public.invoices rename column patient_id to client_id;
alter table public.meeting_cases rename column patient_id to client_id;

-- 4. Índices
alter index public.patients_pkey rename to clients_pkey;
alter index public.patients_coach rename to clients_coach;
alter index public.patients_user_id_key rename to clients_user_id_key;
alter index public.patient_sessions_pkey rename to client_sessions_pkey;
alter index public.patient_sessions_patient rename to client_sessions_client;
alter index public.patient_metrics_pkey rename to client_metrics_pkey;
alter index public.patient_metrics_series rename to client_metrics_series;
alter index public.patient_constraints_pkey rename to client_constraints_pkey;
alter index public.patient_constraints_patient rename to client_constraints_client;
alter index public.patient_programs_pkey rename to client_programs_pkey;
alter index public.payments_patient rename to payments_client;
alter index public.form_submissions_patient rename to form_submissions_client;

-- 5. Renombrado de funciones (ALTER mantiene las dependencias de las policies)
alter function public.my_patient_id() rename to my_client_id;
alter function public.claim_patient() rename to claim_client;
alter function public.can_manage_patient(uuid) rename to can_manage_client;
-- ponytail: can_manage_client conserva el parámetro p_patient; cambiarlo exigiría
-- drop + recrear sus 15+ policies dependientes y nadie lo llama por nombre.

-- 6. assign_program se llama por RPC con argumentos con nombre: recreada con p_client
drop function public.assign_program(uuid, uuid, date);

-- 7. Cuerpos de funciones reescritos a client*

CREATE OR REPLACE FUNCTION public.business_kpis(p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  where status = 'pagado' and paid_at >= p_from and paid_at < p_to;

  select coalesce(sum(amount), 0), count(*) into v_fact_ventas, v_altas
  from public.payments
  where status = 'pagado' and kind = 'venta' and paid_at >= p_from and paid_at < p_to;

  select
    coalesce((select sum(amount) from public.expenses
      where date >= p_from::date and date < p_to::date), 0)
    + coalesce((select sum(base + commission) from public.team_invoices
      where status = 'pagada'
        and make_date(year, month, 1) >= date_trunc('month', p_from)::date
        and make_date(year, month, 1) < p_to::date), 0)
  into v_gastos;

  -- CAC: adquisición = ads + coste de equipo (nóminas + comisiones) del periodo
  select
    coalesce((select sum(amount) from public.expenses
      where category = 'ads' and date >= p_from::date and date < p_to::date), 0)
    + coalesce((select sum(base + commission) from public.team_invoices
      where status = 'pagada'
        and make_date(year, month, 1) >= date_trunc('month', p_from)::date
        and make_date(year, month, 1) < p_to::date), 0)
  into v_adq;

  select count(*) into v_activos from public.clients where status = 'activo';

  select count(*) into v_logradas from public.payments
  where status = 'pagado' and kind = 'renovacion' and paid_at >= p_from and paid_at < p_to;

  -- si renovó, su period_end se movió fuera de la ventana pasada;
  -- lo que queda vencido dentro de la ventana es churn
  select count(*) into v_perdidas from public.clients
  where period_end >= p_from::date and period_end < p_to::date and period_end < current_date;

  select count(*) into v_pendientes from public.clients
  where period_end >= p_from::date and period_end < p_to::date and period_end >= current_date;

  -- LTV histórico: media de lo pagado por cliente (ventas + renovaciones)
  select coalesce(avg(total), 0) into v_ltv from (
    select sum(p.amount) as total
    from public.payments p
    join public.clients pa on pa.id = p.client_id
      or (p.lead_id is not null and pa.lead_id = p.lead_id)
    where p.status = 'pagado'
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
          where x.coach_id = pr.id and x.period_end >= p_from::date
            and x.period_end < p_to::date and x.period_end >= current_date),
        'logradas', (select count(*) from public.payments py
          join public.clients x on x.id = py.client_id
          where x.coach_id = pr.id and py.kind = 'renovacion' and py.status = 'pagado'
            and py.paid_at >= p_from and py.paid_at < p_to),
        'perdidas', (select count(*) from public.clients x
          where x.coach_id = pr.id and x.period_end >= p_from::date
            and x.period_end < p_to::date and x.period_end < current_date)
      ) order by pr.full_name), '[]'::jsonb)
      from public.profiles pr where pr.role = 'coach' and pr.active
    )
  );
end;
$function$

;

CREATE OR REPLACE FUNCTION public.can_manage_client(p_patient uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.clients p
    where p.id = p_patient
      and (p.coach_id = auth.uid() or public.my_role() = 'admin')
  );
$function$

;

CREATE OR REPLACE FUNCTION public.claim_client()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update public.clients p set user_id = auth.uid()
  where lower(p.email) = (select lower(u.email) from auth.users u where u.id = auth.uid())
    and p.user_id is null
    and not exists (select 1 from public.profiles pr where pr.id = auth.uid());
  return public.my_client_id();
end;
$function$

;

CREATE OR REPLACE FUNCTION public.commercial_metrics(p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
select jsonb_build_object(
  'leads_nuevos', (
    select count(*) from public.leads
    where created_at >= p_from and created_at < p_to
  ),
  'leads_ia', (
    select count(*) from public.leads
    where created_at >= p_from and created_at < p_to and booked_by_ia
  ),
  'agendadas', (
    select count(*) from public.appointments
    where starts_at >= p_from and starts_at < p_to and status <> 'cancelada'
  ),
  'realizadas', (
    select count(*) from public.appointments
    where starts_at >= p_from and starts_at < p_to and status = 'realizada'
  ),
  'no_acude', (
    select count(*) from public.appointments
    where starts_at >= p_from and starts_at < p_to and status = 'no_acude'
  ),
  'ventas', (
    select count(*) from public.clients
    where created_at >= p_from and created_at < p_to and lead_id is not null
  ),
  'renovaciones', (
    select count(*) from public.payments
    where kind = 'renovacion' and status = 'pagado'
      and paid_at >= p_from and paid_at < p_to
  ),
  'facturacion', (
    (select coalesce(sum(amount), 0) from public.payments
     where status = 'pagado' and paid_at >= p_from and paid_at < p_to)
    +
    (select coalesce(sum(p.amount_paid), 0) from public.clients p
     where p.created_at >= p_from and p.created_at < p_to
       and p.amount_paid is not null
       and not exists (
         select 1 from public.payments pay
         where pay.status = 'pagado'
           and (pay.client_id = p.id or pay.lead_id = p.lead_id)
       ))
  ),
  'por_closer', (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'nombre', t.full_name,
          'agendadas', t.agendadas,
          'realizadas', t.realizadas,
          'ventas', t.ventas
        )
        order by t.full_name
      ),
      '[]'::jsonb
    )
    from (
      select
        pr.full_name,
        count(a.id) filter (where a.status <> 'cancelada') as agendadas,
        count(a.id) filter (where a.status = 'realizada') as realizadas,
        count(pt.id) as ventas
      from public.profiles pr
      left join public.appointments a
        on a.closer_id = pr.id
        and a.starts_at >= p_from and a.starts_at < p_to
      left join public.clients pt
        on pt.lead_id = a.lead_id
        and pt.created_at >= p_from and pt.created_at < p_to
      where pr.role in ('admin', 'comercial')
      group by pr.full_name
    ) t
  )
);
$function$

;

CREATE OR REPLACE FUNCTION public.complete_my_session(p_session uuid, p_status text, p_rpe integer DEFAULT NULL::integer, p_pain integer DEFAULT NULL::integer, p_feedback text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if p_status not in ('completada', 'saltada', 'pendiente') then
    raise exception 'Estado no válido';
  end if;
  update public.client_sessions
  set status = p_status,
      rpe = case when p_status = 'completada' then p_rpe else null end,
      pain = case when p_status = 'completada' then p_pain else null end,
      feedback = case when p_status = 'completada' then coalesce(p_feedback, '') else '' end,
      completed_at = case when p_status = 'completada' then now() else null end
  where id = p_session and client_id = public.my_client_id();
  if not found then
    raise exception 'No autorizado';
  end if;
end;
$function$

;

CREATE OR REPLACE FUNCTION public.create_invoice(p_payment uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  select * into v_pay from public.payments where id = p_payment and status = 'pagado';
  if not found then
    raise exception 'El pago no existe o no está pagado';
  end if;

  select * into v_client from public.clients
  where id = v_pay.client_id
     or (v_pay.lead_id is not null and lead_id = v_pay.lead_id)
  limit 1;
  if not found then
    raise exception 'Sin cliente asociado al pago';
  end if;

  select coalesce(max(seq), 0) + 1 into v_seq from public.invoices where year = v_year;

  insert into public.invoices (year, seq, payment_id, client_id, concept, total, seller, buyer)
  values (
    v_year, v_seq, p_payment, v_client.id,
    v_pay.program || ' — ' || v_pay.months || ' meses',
    v_pay.amount,
    coalesce((select data->'company' from public.landing_config where id = 1), '{}'::jsonb),
    jsonb_build_object(
      'name', coalesce(nullif(v_client.tax_name, ''), v_client.full_name),
      'nif', v_client.tax_id,
      'address', v_client.tax_address,
      'email', v_client.email
    )
  ) returning id into v_invoice;

  return v_invoice;
end;
$function$

;

CREATE OR REPLACE FUNCTION public.deactivate_assignment(p_assignment uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_client uuid;
begin
  select client_id into v_client from public.client_programs where id = p_assignment;
  if v_client is null or not public.can_manage_client(v_client) then
    raise exception 'No autorizado';
  end if;
  update public.client_programs set active = false where id = p_assignment;
  delete from public.client_sessions
  where assignment_id = p_assignment
    and status = 'pendiente'
    and date >= current_date;
end;
$function$

;

CREATE OR REPLACE FUNCTION public.group_stats(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when public.my_role() is null then null else jsonb_build_object(
    'avg_rpe', (select round(avg(rpe), 1) from public.client_sessions
      where status = 'completada' and date between p_from and p_to and rpe is not null),
    'avg_pain', (select round(avg(pain), 1) from public.client_sessions
      where status = 'completada' and date between p_from and p_to and pain is not null),
    'completadas', (select count(*) from public.client_sessions
      where status = 'completada' and date between p_from and p_to),
    'leaderboard', (
      select coalesce(jsonb_agg(row order by (row->>'completadas')::int desc), '[]'::jsonb)
      from (
        select jsonb_build_object(
          'nombre', pa.full_name,
          'completadas', count(*)
        ) as row
        from public.client_sessions ps
        join public.clients pa on pa.id = ps.client_id
        where ps.status = 'completada' and ps.date between p_from and p_to
        group by pa.id, pa.full_name
        order by count(*) desc
        limit 10
      ) t
    )
  ) end
$function$

;

CREATE OR REPLACE FUNCTION public.handle_lead_sold()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.status = 'vendido' and old.status is distinct from 'vendido'
     and not exists (select 1 from public.clients where lead_id = new.id) then
    insert into public.clients (lead_id, full_name, email, phone, instagram)
    values (new.id, new.full_name, new.email, new.phone, new.instagram);

    insert into public.notifications (user_id, title, body, link)
    select p.id, 'Nuevo cliente por asignar', new.full_name, '/clientes'
    from public.profiles p
    where p.role = 'admin';
  end if;
  return new;
end;
$function$

;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update public.clients set user_id = new.id
  where lower(email) = lower(new.email) and user_id is null;
  if found then
    return new;
  end if;
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    case
      when not exists (select 1 from public.profiles) then 'admin'::public.app_role
      else 'coach'::public.app_role
    end
  );
  return new;
end;
$function$

;

CREATE OR REPLACE FUNCTION public.member_sales(p_user uuid, p_year integer, p_month integer)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(sum(p.amount), 0)
  from public.payments p
  where p.status = 'pagado'
    and p.paid_at >= make_date(p_year, p_month, 1)
    and p.paid_at < make_date(p_year, p_month, 1) + interval '1 month'
    and (
      exists (select 1 from public.appointments a
              where a.lead_id = p.lead_id and a.closer_id = p_user)
      or exists (select 1 from public.clients pa
                 where pa.id = p.client_id and pa.coach_id = p_user)
    )
$function$

;

CREATE OR REPLACE FUNCTION public.my_client_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select id from public.clients where user_id = auth.uid()
$function$

;

CREATE OR REPLACE FUNCTION public.my_week_messages()
 RETURNS TABLE(message text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with base as (
    select p.week_messages,
      pp.start_date - (extract(isodow from pp.start_date)::int - 1)
        + case when extract(isodow from pp.start_date)::int > 5 then 7 else 0 end as monday
    from public.client_programs pp
    join public.programs p on p.id = pp.program_id
    where pp.client_id = public.my_client_id() and pp.active
  )
  select wm->>'text'
  from base
  cross join lateral jsonb_array_elements(base.week_messages) wm
  where (wm->>'week')::int = ((current_date - monday) / 7) + 1
    and coalesce(wm->>'text', '') <> ''
$function$

;

CREATE OR REPLACE FUNCTION public.register_vacation(p_user uuid, p_start date, p_end date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_moved int;
begin
  if public.my_role() <> 'admin' then
    raise exception 'No autorizado';
  end if;
  insert into public.vacations (user_id, start_date, end_date)
  values (p_user, p_start, p_end);
  update public.client_sessions
  set date = date + 7
  where status = 'pendiente'
    and date >= p_start
    and client_id in (
      select id from public.clients where coach_id = p_user and status = 'activo'
    );
  get diagnostics v_moved = row_count;
  return v_moved;
end;
$function$

;

CREATE OR REPLACE FUNCTION public.update_my_profile(p_phone text, p_tax_name text, p_tax_id text, p_tax_address text, p_daily_reminder boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update public.clients
  set phone = coalesce(p_phone, phone),
      tax_name = coalesce(p_tax_name, tax_name),
      tax_id = coalesce(p_tax_id, tax_id),
      tax_address = coalesce(p_tax_address, tax_address),
      daily_reminder = coalesce(p_daily_reminder, daily_reminder)
  where id = public.my_client_id();
  if not found then
    raise exception 'No autorizado';
  end if;
end;
$function$

;

CREATE OR REPLACE FUNCTION public.assign_program(p_client uuid, p_program uuid, p_start date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_assign uuid; v_monday date; v_date date;
  v_rolling boolean; v_weeks int; r record;
begin
  if not public.can_manage_client(p_client) then
    raise exception 'No autorizado';
  end if;
  select rolling, weeks into v_rolling, v_weeks from public.programs where id = p_program;
  insert into public.client_programs (client_id, program_id, start_date)
  values (p_client, p_program, p_start) returning id into v_assign;
  v_monday := p_start - (extract(isodow from p_start)::int - 1);
  if extract(isodow from p_start)::int > 5 then v_monday := v_monday + 7; end if;
  if v_rolling and v_weeks > 0 then
    v_monday := v_monday - (((extract(week from v_monday)::int - 1) % v_weeks)) * 7;
  end if;
  for r in select * from public.program_sessions where program_id = p_program order by week, weekday
  loop
    v_date := v_monday + (r.week - 1) * 7 + (r.weekday - 1);
    if v_date >= p_start then
      insert into public.client_sessions (client_id, assignment_id, date, title, blocks)
      values (p_client, v_assign, v_date, r.title, r.blocks);
    end if;
  end loop;
  return v_assign;
end;
$function$

;

-- 8. Policies (nombres)
alter policy "patients: admin y comercial gestionan" on public.clients rename to "clients: admin y comercial gestionan";
alter policy "patients: coach ve los suyos" on public.clients rename to "clients: coach ve los suyos";
alter policy "patients: coach edita los suyos" on public.clients rename to "clients: coach edita los suyos";
alter policy "patients: cliente ve su ficha" on public.clients rename to "clients: cliente ve su ficha";
alter policy "patient_programs: coach de su cliente" on public.client_programs rename to "client_programs: coach de su cliente";
alter policy "patient_sessions: coach de su cliente" on public.client_sessions rename to "client_sessions: coach de su cliente";
alter policy "patient_sessions: cliente ve las suyas" on public.client_sessions rename to "client_sessions: cliente ve las suyas";
alter policy "patient_metrics: coach de su cliente" on public.client_metrics rename to "client_metrics: coach de su cliente";
alter policy "patient_metrics: cliente ve las suyas" on public.client_metrics rename to "client_metrics: cliente ve las suyas";
alter policy "patient_metrics: cliente registra las suyas" on public.client_metrics rename to "client_metrics: cliente registra las suyas";
alter policy "patient_constraints: coach de su cliente" on public.client_constraints rename to "client_constraints: coach de su cliente";
alter policy "patient_constraints: cliente ve las suyas" on public.client_constraints rename to "client_constraints: cliente ve las suyas";
