-- Fase 4 (RSV-01/03): reservas de plaza y lista de espera con promoción
-- automática.
--
-- Toda escritura pasa por RPCs security definer: la comprobación de aforo
-- exige serializar (select ... for update sobre la sesión) y eso no se puede
-- expresar en una policy de insert. Las tablas solo tienen policies de select.

create table public.session_bookings (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.group_sessions (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  status text not null default 'reservada'
    check (status in ('reservada', 'cancelada', 'asistio', 'no_show')),
  pack_id uuid references public.session_packs (id) on delete set null,
  promoted_from_waitlist boolean not null default false,
  reminder_sent_at timestamptz,
  canceled_at timestamptz,
  created_at timestamptz not null default now()
);

create index session_bookings_session on public.session_bookings (session_id);
create index session_bookings_client on public.session_bookings (client_id);
-- una plaza viva por cliente y sesión; las canceladas quedan como histórico
create unique index session_bookings_one_active
  on public.session_bookings (session_id, client_id)
  where status <> 'cancelada';

alter table public.pack_uses
  add constraint pack_uses_booking_fk
  foreign key (booking_id) references public.session_bookings (id) on delete cascade;

create table public.session_waitlist (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.group_sessions (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (session_id, client_id)
);

create index session_waitlist_session on public.session_waitlist (session_id, created_at);

alter table public.session_bookings enable row level security;
alter table public.session_waitlist enable row level security;

-- lee: el propio cliente, el equipo de ese cliente y el coach de la sesión
create policy "session_bookings: cliente y equipo leen" on public.session_bookings
  for select to authenticated using (
    client_id = public.my_client_id()
    or public.can_manage_client(client_id)
    or exists (
      select 1 from public.group_sessions s
      where s.id = session_id and s.coach_id = auth.uid()
    )
  );

create policy "session_waitlist: cliente y equipo leen" on public.session_waitlist
  for select to authenticated using (
    client_id = public.my_client_id()
    or public.can_manage_client(client_id)
    or exists (
      select 1 from public.group_sessions s
      where s.id = session_id and s.coach_id = auth.uid()
    )
  );

-- policy diferida desde 20260716000400: el cliente lee directo solo las
-- sesiones donde tiene plaza (así el meet_link no se filtra a no reservados)
create policy "group_sessions: cliente ve sus reservadas" on public.group_sessions
  for select to authenticated using (
    exists (
      select 1 from public.session_bookings b
      where b.session_id = id
        and b.client_id = public.my_client_id()
        and b.status <> 'cancelada'
    )
  );

-- Reservar plaza (o entrar en lista de espera si el aforo está lleno).
-- p_client null = el cliente autenticado; el equipo pasa el cliente al que
-- añade a mano. Devuelve 'reservada' o 'lista_espera'.
create function public.book_group_session(p_session uuid, p_client uuid default null)
returns text
language plpgsql security definer set search_path = ''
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

  select * into s from public.group_sessions where id = p_session for update;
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

-- Cancelar una plaza. El cliente respeta la antelación mínima; el equipo
-- (coach de la sesión, coach del cliente o admin) cancela sin restricción.
-- Si queda hueco, promociona al primero de la lista de espera y avisa al
-- coach vía notifications; devuelve el id de la reserva promovida (o null)
-- para que la capa API envíe el email al cliente promovido.
create function public.cancel_group_booking(p_booking uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  b record;
  s record;
  w record;
  v_min int;
  v_count int;
  v_promoted uuid;
begin
  select * into b from public.session_bookings where id = p_booking;
  if b.id is null or b.status = 'cancelada' then
    raise exception 'Reserva no encontrada';
  end if;

  select * into s from public.group_sessions where id = b.session_id for update;

  if b.client_id = public.my_client_id() then
    if s.starts_at <= now() then
      raise exception 'La sesión ya ha empezado';
    end if;
    select min_cancel_hours into v_min from public.booking_settings where id = 1;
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

-- Salir de la lista de espera (el cliente, o el equipo por él)
create function public.leave_session_waitlist(p_session uuid, p_client uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_client uuid := coalesce(p_client, public.my_client_id());
begin
  if v_client is null then
    raise exception 'No autorizado';
  end if;
  if v_client <> public.my_client_id() and not public.can_manage_client(v_client) then
    raise exception 'No autorizado';
  end if;
  delete from public.session_waitlist
  where session_id = p_session and client_id = v_client;
end;
$$;

-- Catálogo del cliente: sesiones futuras visibles para él con ocupación y su
-- estado. Security definer porque el cliente no puede contar reservas ajenas
-- ni leer profiles (nombre del coach); el meet_link solo se devuelve si tiene
-- plaza.
create function public.available_group_sessions()
returns table (
  id uuid,
  title text,
  description text,
  kind text,
  location text,
  meet_link text,
  coach_name text,
  starts_at timestamptz,
  duration_min int,
  capacity int,
  booked bigint,
  my_booking_id uuid,
  my_status text,
  waitlist_pos bigint
)
language sql stable security definer set search_path = ''
as $$
  select
    s.id,
    s.title,
    s.description,
    s.kind,
    s.location,
    case when b.id is not null then s.meet_link else '' end,
    pr.full_name,
    s.starts_at,
    s.duration_min,
    s.capacity,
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
    and s.canceled_at is null
    and s.starts_at > now()
    and s.starts_at < now() + make_interval(days =>
      (select book_ahead_days from public.booking_settings where id = 1))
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

revoke execute on function public.book_group_session(uuid, uuid) from anon;
revoke execute on function public.cancel_group_booking(uuid) from anon;
revoke execute on function public.leave_session_waitlist(uuid, uuid) from anon;
revoke execute on function public.available_group_sessions() from anon;
