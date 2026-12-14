-- Multi-tenant Fase 1 — RPCs tenant-aware (lote 3: reservas/bonos)
-- Todos son security definer → saltan RLS. Fixes:
--   - cargar group_sessions/session_bookings por id con guard account_id (impide operar
--     sobre sesiones/reservas de otro tenant conociendo el uuid);
--   - available_group_sessions: sin el guard, un cliente vería las sesiones abiertas
--     (program_id null) de OTROS coaches;
--   - roster/counts/metrics: agregaban cross-tenant;
--   - booking_settings 'where id = 1' (singleton) → por account.
-- leave_session_waitlist queda SAFE (borra solo por client_id validado) → no se toca.

-- pick_client_pack: guard de tenant (se puede invocar directo con cualquier p_client)
create or replace function public.pick_client_pack(p_client uuid, p_when timestamptz)
returns uuid language sql stable security definer set search_path = ''
as $$
  select p.id from public.session_packs p
  where p.client_id = p_client
    and p.account_id = public.current_account_id()
    and (p.expires_at is null
         or p.expires_at >= (p_when at time zone 'Europe/Madrid')::date)
    and (select count(*) from public.pack_uses u where u.pack_id = p.id)
        < p.total_uses
  order by p.expires_at asc nulls last, p.created_at
  limit 1
$$;

-- book_group_session: la sesión debe ser del tenant del actor
create or replace function public.book_group_session(p_session uuid, p_client uuid default null)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_client uuid := coalesce(p_client, public.my_client_id());
  v_self boolean := p_client is null or p_client = public.my_client_id();
  s record;
  v_count int;
begin
  if v_client is null then
    raise exception 'No autorizado';
  end if;
  if not v_self and not public.can_manage_client(v_client) then
    raise exception 'No autorizado';
  end if;

  select * into s from public.group_sessions
  where id = p_session and account_id = public.current_account_id() for update;
  if s.id is null or s.canceled_at is not null or s.starts_at <= now() then
    raise exception 'Sesión no disponible';
  end if;

  if v_self then
    if not exists (
      select 1 from public.clients c
      where c.id = v_client and c.status = 'activo'
    ) then
      raise exception 'No autorizado';
    end if;
    if s.program_id is not null and not exists (
      select 1 from public.client_programs cp
      where cp.client_id = v_client
        and cp.program_id = s.program_id
        and cp.active
    ) then
      raise exception 'Sesión no disponible';
    end if;
  end if;

  if exists (
    select 1 from public.session_bookings b
    where b.session_id = p_session
      and b.client_id = v_client
      and b.status <> 'cancelada'
  ) then
    raise exception 'Ya hay una plaza reservada para esta sesión';
  end if;

  select count(*) into v_count from public.session_bookings
  where session_id = p_session and status <> 'cancelada';

  if v_count >= s.capacity then
    insert into public.session_waitlist (session_id, client_id)
    values (p_session, v_client)
    on conflict (session_id, client_id) do nothing;
    return 'lista_espera';
  end if;

  insert into public.session_bookings (session_id, client_id, pack_id)
  values (p_session, v_client, public.pick_client_pack(v_client, s.starts_at));
  delete from public.session_waitlist
  where session_id = p_session and client_id = v_client;
  return 'reservada';
end;
$$;

-- cancel_group_booking: reserva del tenant + booking_settings por account
create or replace function public.cancel_group_booking(p_booking uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  b record;
  s record;
  w record;
  v_min int;
  v_count int;
  v_promoted uuid;
begin
  select * into b from public.session_bookings
  where id = p_booking and account_id = public.current_account_id();
  if b.id is null or b.status = 'cancelada' then
    raise exception 'Reserva no encontrada';
  end if;

  select * into s from public.group_sessions where id = b.session_id for update;

  if b.client_id = public.my_client_id() then
    if s.starts_at <= now() then
      raise exception 'La sesión ya ha empezado';
    end if;
    select min_cancel_hours into v_min from public.booking_settings
    where account_id = public.current_account_id();
    if s.starts_at - make_interval(hours => coalesce(v_min, 0)) < now() then
      raise exception 'Fuera del plazo de cancelación';
    end if;
  elsif not (s.coach_id = auth.uid() or public.can_manage_client(b.client_id)) then
    raise exception 'No autorizado';
  end if;

  update public.session_bookings
  set status = 'cancelada', canceled_at = now()
  where id = p_booking;

  if s.canceled_at is null and s.starts_at > now() then
    select count(*) into v_count from public.session_bookings
    where session_id = s.id and status <> 'cancelada';
    if v_count < s.capacity then
      select * into w from public.session_waitlist
      where session_id = s.id
      order by created_at
      limit 1;
      if w.id is not null then
        insert into public.session_bookings
          (session_id, client_id, pack_id, promoted_from_waitlist)
        values
          (s.id, w.client_id, public.pick_client_pack(w.client_id, s.starts_at), true)
        returning id into v_promoted;
        delete from public.session_waitlist where id = w.id;
        insert into public.notifications (user_id, title, body, link)
        select s.coach_id,
               'Plaza cubierta desde la lista de espera',
               c.full_name || ' — ' || s.title || ' · '
                 || to_char(s.starts_at at time zone 'Europe/Madrid', 'DD/MM HH24:MI'),
               '/reservas'
        from public.clients c
        where c.id = w.client_id;
      end if;
    end if;
  end if;

  return v_promoted;
end;
$$;

-- available_group_sessions: solo sesiones del tenant + booking_settings por account
create or replace function public.available_group_sessions()
returns table (
  id uuid, title text, description text, kind text, location text, meet_link text,
  coach_name text, starts_at timestamptz, duration_min int, capacity int,
  booked bigint, my_booking_id uuid, my_status text, waitlist_pos bigint
)
language sql stable security definer set search_path = ''
as $$
  select
    s.id, s.title, s.description, s.kind, s.location,
    case when b.id is not null then s.meet_link else '' end,
    pr.full_name, s.starts_at, s.duration_min, s.capacity,
    (select count(*) from public.session_bookings x
     where x.session_id = s.id and x.status <> 'cancelada'),
    b.id,
    case
      when b.id is not null then 'reservada'
      when w.id is not null then 'lista_espera'
    end,
    case when w.id is not null then (
      select count(*) from public.session_waitlist w2
      where w2.session_id = s.id and w2.created_at <= w.created_at
    ) end
  from public.group_sessions s
  join public.profiles pr on pr.id = s.coach_id
  left join public.session_bookings b
    on b.session_id = s.id
   and b.client_id = public.my_client_id()
   and b.status <> 'cancelada'
  left join public.session_waitlist w
    on w.session_id = s.id and w.client_id = public.my_client_id()
  where public.my_client_id() is not null
    and s.account_id = public.current_account_id()
    and s.canceled_at is null
    and s.starts_at > now()
    and s.starts_at < now() + make_interval(days =>
      (select book_ahead_days from public.booking_settings
       where account_id = public.current_account_id()))
    and (
      s.program_id is null
      or exists (
        select 1 from public.client_programs cp
        where cp.client_id = public.my_client_id()
          and cp.program_id = s.program_id
          and cp.active
      )
    )
    and exists (
      select 1 from public.clients c
      where c.id = public.my_client_id() and c.status = 'activo'
    )
  order by s.starts_at
$$;

-- session_roster: roster solo del tenant
create or replace function public.session_roster(p_session uuid)
returns table (
  booking_id uuid, waitlist_id bigint, client_id uuid, client_name text,
  status text, promoted boolean, has_pack boolean, created_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select x.* from (
    select b.id as booking_id, null::bigint as waitlist_id, b.client_id,
           c.full_name as client_name, b.status, b.promoted_from_waitlist,
           b.pack_id is not null, b.created_at
    from public.session_bookings b
    join public.clients c on c.id = b.client_id
    where b.session_id = p_session and b.status <> 'cancelada'
      and b.account_id = public.current_account_id()
    union all
    select null, w.id, w.client_id, c.full_name, 'lista_espera', false,
           false, w.created_at
    from public.session_waitlist w
    join public.clients c on c.id = w.client_id
    where w.session_id = p_session
      and w.account_id = public.current_account_id()
  ) x
  where public.my_role() in ('admin', 'coach')
  order by x.status = 'lista_espera', x.created_at
$$;

-- session_booked_counts: solo sesiones del tenant
create or replace function public.session_booked_counts(p_from timestamptz)
returns table (session_id uuid, booked bigint, waiting bigint)
language sql stable security definer set search_path = ''
as $$
  select s.id,
         (select count(*) from public.session_bookings b
          where b.session_id = s.id and b.status <> 'cancelada'),
         (select count(*) from public.session_waitlist w
          where w.session_id = s.id)
  from public.group_sessions s
  where public.my_role() in ('admin', 'coach')
    and s.account_id = public.current_account_id()
    and s.starts_at >= p_from
$$;

-- set_booking_attendance: reserva del tenant
create or replace function public.set_booking_attendance(p_booking uuid, p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  b record;
  v_coach uuid;
begin
  if p_status not in ('reservada', 'asistio', 'no_show') then
    raise exception 'Estado no válido';
  end if;
  select * into b from public.session_bookings
  where id = p_booking and account_id = public.current_account_id();
  if b.id is null or b.status = 'cancelada' then
    raise exception 'Reserva no encontrada';
  end if;
  select coach_id into v_coach from public.group_sessions where id = b.session_id;
  if not (v_coach = auth.uid() or public.can_manage_client(b.client_id)) then
    raise exception 'No autorizado';
  end if;

  update public.session_bookings set status = p_status where id = p_booking;

  if p_status = 'asistio' and b.pack_id is not null then
    if (select count(*) from public.pack_uses u where u.pack_id = b.pack_id)
       < (select total_uses from public.session_packs where id = b.pack_id) then
      insert into public.pack_uses (pack_id, booking_id)
      values (b.pack_id, p_booking)
      on conflict (booking_id) do nothing;
    end if;
  elsif p_status <> 'asistio' then
    delete from public.pack_uses where booking_id = p_booking;
  end if;
end;
$$;

-- cancel_group_session: sesión del tenant (cerraba la fuga admin cross-tenant)
create or replace function public.cancel_group_session(p_session uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  s record;
begin
  select * into s from public.group_sessions
  where id = p_session and account_id = public.current_account_id();
  if s.id is null then
    raise exception 'Sesión no encontrada';
  end if;
  if not (s.coach_id = auth.uid() or public.my_role() = 'admin') then
    raise exception 'No autorizado';
  end if;
  update public.group_sessions set canceled_at = now()
  where id = p_session and canceled_at is null;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'email', c.email, 'name', c.full_name)), '[]'::jsonb)
    from public.session_bookings b
    join public.clients c on c.id = b.client_id
    where b.session_id = p_session and b.status <> 'cancelada'
  );
end;
$$;

-- group_booking_metrics: métricas solo del tenant
create or replace function public.group_booking_metrics(p_from date, p_to date)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with sess as (
    select s.id, s.capacity,
      to_char(s.starts_at at time zone 'Europe/Madrid', 'HH24:00') as franja,
      (select count(*) from public.session_bookings b
       where b.session_id = s.id and b.status <> 'cancelada') as booked,
      (select count(*) from public.session_bookings b
       where b.session_id = s.id and b.status = 'asistio') as attended,
      (select count(*) from public.session_bookings b
       where b.session_id = s.id and b.status = 'no_show') as noshow
    from public.group_sessions s
    where s.canceled_at is null
      and s.account_id = public.current_account_id()
      and s.starts_at < now()
      and (s.starts_at at time zone 'Europe/Madrid')::date between p_from and p_to
  )
  select case when public.my_role() in ('admin', 'coach') then jsonb_build_object(
    'sesiones', (select count(*) from sess),
    'reservas', (select coalesce(sum(booked), 0) from sess),
    'ocupacion_pct', (select round(avg(booked::numeric / capacity) * 100, 1) from sess),
    'asistencia_pct', (
      select round(sum(attended)::numeric
        / nullif(sum(attended) + sum(noshow), 0) * 100, 1)
      from sess),
    'por_franja', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'franja', franja, 'sesiones', n, 'ocupacion_pct', pct
      ) order by franja), '[]'::jsonb)
      from (
        select franja, count(*) as n,
               round(avg(booked::numeric / capacity) * 100, 1) as pct
        from sess
        group by franja
      ) f
    )
  ) end
$$;
