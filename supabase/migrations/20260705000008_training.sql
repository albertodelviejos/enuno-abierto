-- P1: biblioteca de ejercicios y programas + entrenamiento del cliente

create table public.exercises (
  id bigint generated always as identity primary key,
  name text not null,
  video_url text not null default '',
  body_zone text not null default '',
  created_at timestamptz not null default now()
);

create table public.programs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  body_zone text not null default '',
  weeks int not null default 1 check (weeks between 1 and 52),
  created_at timestamptz not null default now()
);

-- Plantilla de sesiones: semana (1..weeks) x día ISO (1=lunes .. 7=domingo)
-- blocks: [{ name, content, exercise_ids: [] }]
create table public.program_sessions (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id) on delete cascade,
  week int not null default 1 check (week between 1 and 52),
  weekday int not null check (weekday between 1 and 7),
  title text not null default 'Sesión',
  blocks jsonb not null default '[]'
);

create index program_sessions_program on public.program_sessions (program_id, week, weekday);

create table public.patient_programs (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete cascade,
  program_id uuid not null references public.programs (id),
  start_date date not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Sesiones concretas del cliente (materializadas para poder editarlas una a una)
create table public.patient_sessions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete cascade,
  assignment_id uuid references public.patient_programs (id) on delete cascade,
  date date not null,
  title text not null,
  blocks jsonb not null default '[]',
  status text not null default 'pendiente', -- pendiente | completada | saltada
  rpe int check (rpe between 1 and 10),
  pain int check (pain between 0 and 10),
  feedback text not null default '',
  completed_at timestamptz
);

create index patient_sessions_patient on public.patient_sessions (patient_id, date);

-- RLS
alter table public.exercises enable row level security;
alter table public.programs enable row level security;
alter table public.program_sessions enable row level security;
alter table public.patient_programs enable row level security;
alter table public.patient_sessions enable row level security;

create policy "exercises: equipo lee" on public.exercises
  for select to authenticated using (true);
create policy "exercises: coach y admin gestionan" on public.exercises
  for all to authenticated
  using (public.my_role() in ('admin', 'coach'))
  with check (public.my_role() in ('admin', 'coach'));

create policy "programs: equipo lee" on public.programs
  for select to authenticated using (true);
create policy "programs: coach y admin gestionan" on public.programs
  for all to authenticated
  using (public.my_role() in ('admin', 'coach'))
  with check (public.my_role() in ('admin', 'coach'));

create policy "program_sessions: equipo lee" on public.program_sessions
  for select to authenticated using (true);
create policy "program_sessions: coach y admin gestionan" on public.program_sessions
  for all to authenticated
  using (public.my_role() in ('admin', 'coach'))
  with check (public.my_role() in ('admin', 'coach'));

-- El coach solo toca el entrenamiento de sus clientes; el admin todo
create function public.can_manage_patient(p_patient uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.patients p
    where p.id = p_patient
      and (p.coach_id = auth.uid() or public.my_role() = 'admin')
  );
$$;

create policy "patient_programs: coach de su cliente" on public.patient_programs
  for all to authenticated
  using (public.can_manage_patient(patient_id))
  with check (public.can_manage_patient(patient_id));

create policy "patient_sessions: coach de su cliente" on public.patient_sessions
  for all to authenticated
  using (public.can_manage_patient(patient_id))
  with check (public.can_manage_patient(patient_id));

-- Asignar programa: materializa las sesiones desde la semana del inicio
create function public.assign_program(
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
  r record;
begin
  if not public.can_manage_patient(p_patient) then
    raise exception 'No autorizado';
  end if;

  insert into public.patient_programs (patient_id, program_id, start_date)
  values (p_patient, p_program, p_start)
  returning id into v_assign;

  v_monday := p_start - (extract(isodow from p_start)::int - 1);
  -- asignado en fin de semana: la semana 1 empieza el lunes siguiente
  if extract(isodow from p_start)::int > 5 then
    v_monday := v_monday + 7;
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

-- Desactivar asignación: borra las sesiones pendientes futuras, conserva el histórico
create function public.deactivate_assignment(p_assignment uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_patient uuid;
begin
  select patient_id into v_patient from public.patient_programs where id = p_assignment;
  if v_patient is null or not public.can_manage_patient(v_patient) then
    raise exception 'No autorizado';
  end if;
  update public.patient_programs set active = false where id = p_assignment;
  delete from public.patient_sessions
  where assignment_id = p_assignment
    and status = 'pendiente'
    and date >= current_date;
end;
$$;

-- Pestaña Biblioteca
insert into public.role_tabs (role, tab_key, label, position) values
  ('admin', 'biblioteca', 'Biblioteca', 4),
  ('coach', 'biblioteca', 'Biblioteca', 2);
update public.role_tabs set position = 5 where role = 'admin' and tab_key = 'cuadro-mandos';
update public.role_tabs set position = 6 where role = 'admin' and tab_key = 'equipo';
update public.role_tabs set position = 7 where role = 'admin' and tab_key = 'recursos';
update public.role_tabs set position = 8 where role = 'admin' and tab_key = 'ajustes';
update public.role_tabs set position = 3 where role = 'coach' and tab_key = 'ajustes';
