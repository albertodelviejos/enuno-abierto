-- P4 tanda 2: comunidad (COM-01/02), chat interno (CHT-01) y programa grupal (ADV)

-- COM-01: feed de la comunidad (publica el equipo, leen también los clientes)
create table public.community_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null,
  media_url text not null default '',
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);

create index community_posts_feed on public.community_posts (pinned desc, created_at desc);

alter table public.community_posts enable row level security;
create policy "posts: equipo gestiona" on public.community_posts
  for all to authenticated
  using (public.my_role() is not null) with check (public.my_role() is not null);
create policy "posts: clientes leen" on public.community_posts
  for select to authenticated using (public.my_patient_id() is not null);

-- COM-02: cursos tipo Skool (curso -> secciones -> lecciones con video)
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  position int not null default 0,
  published boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.course_lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  section text not null default '',
  title text not null,
  video_url text not null default '',
  content text not null default '',
  position int not null default 0
);

create index course_lessons_course on public.course_lessons (course_id, position);

alter table public.courses enable row level security;
alter table public.course_lessons enable row level security;
create policy "courses: equipo gestiona" on public.courses
  for all to authenticated
  using (public.my_role() is not null) with check (public.my_role() is not null);
create policy "courses: clientes ven publicados" on public.courses
  for select to authenticated
  using (published and public.my_patient_id() is not null);
create policy "lessons: equipo gestiona" on public.course_lessons
  for all to authenticated
  using (public.my_role() is not null) with check (public.my_role() is not null);
create policy "lessons: clientes ven de cursos publicados" on public.course_lessons
  for select to authenticated
  using (
    public.my_patient_id() is not null
    and exists (select 1 from public.courses c where c.id = course_id and c.published)
  );

-- CHT-01: chat interno por canales (texto; Realtime para el directo)
create table public.chat_messages (
  id bigint generated always as identity primary key,
  channel text not null default 'general',
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create index chat_messages_channel on public.chat_messages (channel, created_at desc);

alter table public.chat_messages enable row level security;
create policy "chat: equipo lee" on public.chat_messages
  for select to authenticated using (public.my_role() is not null);
create policy "chat: cada uno escribe como él mismo" on public.chat_messages
  for insert to authenticated
  with check (public.my_role() is not null and author_id = auth.uid());

-- Realtime para el chat
alter publication supabase_realtime add table public.chat_messages;

-- ADV-01: programas "rolling": todos los clientes ven la semana natural en curso
alter table public.programs add column rolling boolean not null default false;

-- ADV-02/03: métricas agregadas del grupo + leaderboard mensual (equipo)
create function public.group_stats(p_from date, p_to date)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when public.my_role() is null then null else jsonb_build_object(
    'avg_rpe', (select round(avg(rpe), 1) from public.patient_sessions
      where status = 'completada' and date between p_from and p_to and rpe is not null),
    'avg_pain', (select round(avg(pain), 1) from public.patient_sessions
      where status = 'completada' and date between p_from and p_to and pain is not null),
    'completadas', (select count(*) from public.patient_sessions
      where status = 'completada' and date between p_from and p_to),
    'leaderboard', (
      select coalesce(jsonb_agg(row order by (row->>'completadas')::int desc), '[]'::jsonb)
      from (
        select jsonb_build_object(
          'nombre', pa.full_name,
          'completadas', count(*)
        ) as row
        from public.patient_sessions ps
        join public.patients pa on pa.id = ps.patient_id
        where ps.status = 'completada' and ps.date between p_from and p_to
        group by pa.id, pa.full_name
        order by count(*) desc
        limit 10
      ) t
    )
  ) end
$$;

revoke execute on function public.group_stats(date, date) from anon;

-- Pestaña Comunidad para el equipo
insert into public.role_tabs (role, tab_key, label, position) values
  ('admin', 'comunidad', 'Comunidad', 92),
  ('comercial', 'comunidad', 'Comunidad', 92),
  ('coach', 'comunidad', 'Comunidad', 92);

-- ADV-01: asignar un programa rolling alinea al cliente con el ciclo global
-- (la semana del programa la marca la semana ISO natural; todos van a la vez).
-- ponytail: materializa el ciclo en curso; al terminar, reasignar (o cron futuro).
create or replace function public.assign_program(
  p_patient uuid,
  p_program uuid,
  p_start date
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_assign uuid;
  v_monday date;
  v_date date;
  v_rolling boolean;
  v_weeks int;
  r record;
begin
  if not public.can_manage_patient(p_patient) then
    raise exception 'No autorizado';
  end if;

  select rolling, weeks into v_rolling, v_weeks
  from public.programs where id = p_program;

  insert into public.patient_programs (patient_id, program_id, start_date)
  values (p_patient, p_program, p_start)
  returning id into v_assign;

  v_monday := p_start - (extract(isodow from p_start)::int - 1);
  if extract(isodow from p_start)::int > 5 then
    v_monday := v_monday + 7;
  end if;

  if v_rolling and v_weeks > 0 then
    v_monday := v_monday
      - (((extract(week from v_monday)::int - 1) % v_weeks)) * 7;
  end if;

  for r in
    select * from public.program_sessions
    where program_id = p_program
    order by week, weekday
  loop
    v_date := v_monday + (r.week - 1) * 7 + (r.weekday - 1);
    if v_date >= p_start then
      insert into public.patient_sessions (patient_id, assignment_id, date, title, blocks)
      values (p_patient, v_assign, v_date, r.title, r.blocks);
    end if;
  end loop;

  return v_assign;
end;
$$;
