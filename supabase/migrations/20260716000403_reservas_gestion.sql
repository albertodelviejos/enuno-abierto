-- Fase 4 (RSV-02/05): gestión de asistentes, asistencia con descuento de
-- bono y métricas de ocupación/asistencia para el panel.

-- Asistentes y lista de espera de una sesión con nombre del cliente. El coach
-- de la sesión puede no ser el coach del cliente y su RLS de clients no le
-- deja leer la ficha: esta función expone solo el nombre (patrón
-- thread_member_names).
create function public.session_roster(p_session uuid)
returns table (
  booking_id uuid,
  waitlist_id bigint,
  client_id uuid,
  client_name text,
  status text,
  promoted boolean,
  has_pack boolean,
  created_at timestamptz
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
    union all
    select null, w.id, w.client_id, c.full_name, 'lista_espera', false,
           false, w.created_at
    from public.session_waitlist w
    join public.clients c on c.id = w.client_id
    where w.session_id = p_session
  ) x
  where public.my_role() in ('admin', 'coach')
  order by x.status = 'lista_espera', x.created_at
$$;

-- Ocupación por sesión para el listado del panel (un coach ve reservas de
-- clientes que no son suyos solo como número)
create function public.session_booked_counts(p_from timestamptz)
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
    and s.starts_at >= p_from
$$;

-- Marcar asistencia. 'asistio' descuenta un uso del bono enlazado a la
-- reserva (idempotente por el unique de pack_uses.booking_id); volver a
-- 'reservada' o 'no_show' lo devuelve.
create function public.set_booking_attendance(p_booking uuid, p_status text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  b record;
  v_coach uuid;
begin
  if p_status not in ('reservada', 'asistio', 'no_show') then
    raise exception 'Estado no válido';
  end if;
  select * into b from public.session_bookings where id = p_booking;
  if b.id is null or b.status = 'cancelada' then
    raise exception 'Reserva no encontrada';
  end if;
  select coach_id into v_coach from public.group_sessions where id = b.session_id;
  if not (v_coach = auth.uid() or public.can_manage_client(b.client_id)) then
    raise exception 'No autorizado';
  end if;

  update public.session_bookings set status = p_status where id = p_booking;

  if p_status = 'asistio' and b.pack_id is not null then
    -- no descuenta si el bono ya está agotado por otras reservas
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

-- Cancelar una sesión completa (coach responsable o admin). Devuelve los
-- clientes con plaza para que la capa API les avise por email.
create function public.cancel_group_session(p_session uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  s record;
begin
  select * into s from public.group_sessions where id = p_session;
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

-- Métricas simples (RSV-05): % de asistencia, ocupación media y ocupación
-- por franja horaria de las sesiones ya empezadas del rango.
create function public.group_booking_metrics(p_from date, p_to date)
returns jsonb
language sql stable security definer set search_path = ''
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
      and s.starts_at < now()
      and (s.starts_at at time zone 'Europe/Madrid')::date between p_from and p_to
  )
  -- comprobación en positivo: para un cliente my_role() es null y un
  -- "not in" evaluaría a null (falsy), colándose por el else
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
        'franja', franja,
        'sesiones', n,
        'ocupacion_pct', pct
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

revoke execute on function public.session_roster(uuid) from anon;
revoke execute on function public.session_booked_counts(timestamptz) from anon;
revoke execute on function public.set_booking_attendance(uuid, text) from anon;
revoke execute on function public.cancel_group_session(uuid) from anon;
revoke execute on function public.group_booking_metrics(date, date) from anon;
