-- CRM: leads, citas, horarios, casos de éxito, plantillas, landing

create type public.lead_status as enum (
  'sin_contactar', 'avisado', 'caso_enviado', 'recordado',
  'vendido', 'perdido', 'cancelado', 'no_acude'
);

create type public.appointment_status as enum (
  'agendada', 'realizada', 'no_acude', 'cancelada'
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null default '',
  phone text not null default '',
  instagram text not null default '',
  form jsonb not null default '{}',
  status public.lead_status not null default 'sin_contactar',
  source text not null default 'landing',
  booked_by_ia boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  closer_id uuid not null references public.profiles (id),
  starts_at timestamptz not null,
  meet_link text not null default '',
  status public.appointment_status not null default 'agendada',
  created_at timestamptz not null default now(),
  unique (closer_id, starts_at)
);

create table public.closer_schedules (
  id bigint generated always as identity primary key,
  closer_id uuid not null references public.profiles (id) on delete cascade,
  weekday int not null check (weekday between 0 and 6), -- 0 = domingo
  start_time time not null,
  end_time time not null,
  slot_minutes int not null default 60,
  check (end_time > start_time)
);

create table public.success_stories (
  id bigint generated always as identity primary key,
  name text not null,
  problem text not null,
  video_url text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table public.message_templates (
  id bigint generated always as identity primary key,
  context text not null, -- lead_intro | caso_exito | recordatorio | libre
  label text not null,
  body text not null
);

create table public.landing_config (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'
);

-- RLS: app interna de equipo; landing pública solo vía funciones security definer
alter table public.leads enable row level security;
alter table public.appointments enable row level security;
alter table public.closer_schedules enable row level security;
alter table public.success_stories enable row level security;
alter table public.message_templates enable row level security;
alter table public.landing_config enable row level security;

create policy "leads: equipo comercial gestiona" on public.leads
  for all to authenticated
  using (public.my_role() in ('admin', 'comercial'))
  with check (public.my_role() in ('admin', 'comercial'));

create policy "appointments: equipo comercial gestiona" on public.appointments
  for all to authenticated
  using (public.my_role() in ('admin', 'comercial'))
  with check (public.my_role() in ('admin', 'comercial'));

create policy "schedules: equipo lee" on public.closer_schedules
  for select to authenticated using (true);

create policy "schedules: admin gestiona" on public.closer_schedules
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

create policy "stories: equipo lee" on public.success_stories
  for select to authenticated using (true);

create policy "stories: comercial y admin gestionan" on public.success_stories
  for all to authenticated
  using (public.my_role() in ('admin', 'comercial'))
  with check (public.my_role() in ('admin', 'comercial'));

create policy "templates: equipo lee" on public.message_templates
  for select to authenticated using (true);

create policy "templates: comercial y admin gestionan" on public.message_templates
  for all to authenticated
  using (public.my_role() in ('admin', 'comercial'))
  with check (public.my_role() in ('admin', 'comercial'));

create policy "landing: público lee" on public.landing_config
  for select to anon, authenticated using (true);

create policy "landing: admin edita" on public.landing_config
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

create policy "stories: público lee" on public.success_stories
  for select to anon using (true);

-- ponytail: zona horaria fija Europe/Madrid; multi-zona cuando haga falta
create function public.available_slots(days_ahead int default 14)
returns table (starts_at timestamptz, closer_id uuid)
language sql stable security definer set search_path = ''
as $$
  with slots as (
    select
      ((d::date + cs.start_time + make_interval(mins => n::int * cs.slot_minutes))
        at time zone 'Europe/Madrid') as starts_at,
      cs.closer_id
    from public.closer_schedules cs
    cross join generate_series(current_date, current_date + days_ahead, interval '1 day') d
    cross join lateral generate_series(
      0,
      (extract(epoch from (cs.end_time - cs.start_time)) / 60 / cs.slot_minutes)::int - 1
    ) n
    where extract(dow from d) = cs.weekday
  )
  select s.starts_at, s.closer_id
  from slots s
  where s.starts_at > now() + interval '2 hours'
    and not exists (
      select 1 from public.appointments a
      where a.closer_id = s.closer_id
        and a.starts_at = s.starts_at
        and a.status <> 'cancelada'
    )
  order by s.starts_at;
$$;

grant execute on function public.available_slots to anon;

create function public.book_slot(
  p_full_name text,
  p_email text,
  p_phone text,
  p_instagram text,
  p_form jsonb,
  p_starts_at timestamptz
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_closer uuid;
  v_lead uuid;
  v_appt uuid;
begin
  -- validación en el borde público
  if char_length(trim(p_full_name)) < 2 or char_length(p_full_name) > 120
     or char_length(p_email) > 200 or char_length(p_phone) > 30
     or char_length(p_instagram) > 100 or pg_column_size(p_form) > 8192 then
    raise exception 'Datos no válidos';
  end if;

  select a.closer_id into v_closer
  from public.available_slots(60) a
  where a.starts_at = p_starts_at
  limit 1;

  if v_closer is null then
    raise exception 'Hueco no disponible';
  end if;

  insert into public.leads (full_name, email, phone, instagram, form, source)
  values (trim(p_full_name), trim(p_email), trim(p_phone), trim(p_instagram), p_form, 'landing')
  returning id into v_lead;

  insert into public.appointments (lead_id, closer_id, starts_at)
  values (v_lead, v_closer, p_starts_at)
  returning id into v_appt;

  insert into public.notifications (user_id, title, body, link)
  select p.id,
         'Nuevo lead agendado',
         p_full_name || ' — ' || to_char(p_starts_at at time zone 'Europe/Madrid', 'DD/MM HH24:MI'),
         '/leads'
  from public.profiles p
  where p.role in ('admin', 'comercial');

  return v_appt;
end;
$$;

grant execute on function public.book_slot to anon;

create function public.appointment_public(p_id uuid)
returns table (starts_at timestamptz, closer_name text)
language sql stable security definer set search_path = ''
as $$
  select a.starts_at, p.full_name
  from public.appointments a
  join public.profiles p on p.id = a.closer_id
  where a.id = p_id;
$$;

grant execute on function public.appointment_public to anon;

-- Pestaña de recursos para admin y comercial
insert into public.role_tabs (role, tab_key, label, position) values
  ('admin', 'recursos', 'Recursos', 6),
  ('comercial', 'recursos', 'Recursos', 3);
update public.role_tabs set position = 7 where role = 'admin' and tab_key = 'ajustes';
update public.role_tabs set position = 4 where role = 'comercial' and tab_key = 'ajustes';

-- Seeds
insert into public.message_templates (context, label, body) values
  ('lead_intro', 'Aviso de cita', 'Buenas {{lead.nombre}} 👋 Soy {{closer.nombre}}. Te escribo para que me tengas a mano por aquí y confirmarte que nos vemos el {{cita.fecha}} a las {{cita.hora}}. ¡Nos vemos muy pronto!'),
  ('caso_exito', 'Enviar caso de éxito', 'Buenas {{lead.nombre}} 👋 Me ha recordado mucho tu situación a la de {{caso.nombre}}, que también tuvo {{caso.problema}} y lo pasó bastante mal. Mira su historia: {{caso.video}} — Nos vemos muy pronto 💪'),
  ('recordatorio', 'Recordatorio 24h', 'Buenas {{lead.nombre}}, te recuerdo que nos vemos mañana a las {{cita.hora}}. Por favor, confírmame la cita para no perder el hueco 🙏 Aquí tienes el enlace a la videollamada: {{cita.meet}}');

insert into public.landing_config (id, data) values (1, '{
  "headline": "Agenda tu llamada de valoración",
  "subheadline": "Cuéntanos tu caso y elige el hueco que mejor te venga. La llamada es por videoconferencia y dura unos 45 minutos.",
  "video_url": "",
  "prep": "Mírate el vídeo antes de la llamada y conéctate desde un sitio tranquilo con buena conexión.",
  "cancel_policy": "Si no puedes asistir, avísanos con al menos 24 horas de antelación para liberar el hueco.",
  "contact": ""
}');
