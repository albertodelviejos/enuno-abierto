-- P4 tanda 1: vacaciones (EQP-02), tareas (TSK), reuniones (MTG),
-- recursos internos (RSC) y remates (COM-03, ADS-03 manual)

-- EQP-02: vacaciones -> desplaza +7 días las sesiones pendientes de sus clientes
create table public.vacations (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  start_date date not null,
  end_date date not null,
  created_at timestamptz not null default now()
);

alter table public.vacations enable row level security;
create policy "vacations: admin gestiona" on public.vacations
  for all to authenticated
  using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy "vacations: cada uno ve las suyas" on public.vacations
  for select to authenticated using (user_id = auth.uid());

create function public.register_vacation(p_user uuid, p_start date, p_end date)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_moved int;
begin
  if public.my_role() <> 'admin' then
    raise exception 'No autorizado';
  end if;
  insert into public.vacations (user_id, start_date, end_date)
  values (p_user, p_start, p_end);
  update public.patient_sessions
  set date = date + 7
  where status = 'pendiente'
    and date >= p_start
    and patient_id in (
      select id from public.patients where coach_id = p_user and status = 'activo'
    );
  get diagnostics v_moved = row_count;
  return v_moved;
end;
$$;

revoke execute on function public.register_vacation(uuid, date, date) from anon;

-- TSK-01: panel personal (foco del mes, objetivos, dianas, notas)
create table public.personal_boards (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  focus_month text not null default '',
  week_goals text not null default '',
  day_targets text not null default '',
  notes text not null default ''
);

alter table public.personal_boards enable row level security;
create policy "personal_boards: cada uno el suyo" on public.personal_boards
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- TSK-02/03 + MTG-03: tareas por miembro o rol, puntuales o recurrentes
create table public.tasks (
  id bigint generated always as identity primary key,
  title text not null,
  assignee_id uuid references public.profiles (id) on delete cascade,
  role public.app_role, -- alternativa: asignada a todo un rol
  due_date date,
  recurring text not null default '', -- '', diaria, semanal, mensual
  link text not null default '',
  meeting_id uuid,
  done_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index tasks_assignee on public.tasks (assignee_id) where done_at is null;

alter table public.tasks enable row level security;
create policy "tasks: equipo" on public.tasks
  for all to authenticated
  using (public.my_role() is not null) with check (public.my_role() is not null);

-- MTG-01/02: reuniones y casos clínicos
create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'semanal', -- semanal, clínica, dirección…
  date timestamptz not null,
  attendees uuid[] not null default '{}',
  agenda text not null default '',
  prep text not null default '',   -- preparación (la UI la muestra solo a managers)
  minutes text not null default '', -- acta / puntos (MTG-03 con IA)
  created_at timestamptz not null default now()
);

create table public.meeting_cases (
  id bigint generated always as identity primary key,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  patient_id uuid references public.patients (id) on delete set null,
  situation text not null default '',
  proposal text not null default '',
  status text not null default 'abierto' -- abierto, decidido, aplicado
);

alter table public.meetings enable row level security;
alter table public.meeting_cases enable row level security;
create policy "meetings: equipo" on public.meetings
  for all to authenticated
  using (public.my_role() is not null) with check (public.my_role() is not null);
create policy "meeting_cases: equipo" on public.meeting_cases
  for all to authenticated
  using (public.my_role() is not null) with check (public.my_role() is not null);

-- RSC-01: recursos internos del equipo (tutoriales, docs de estrategia)
create table public.internal_resources (
  id bigint generated always as identity primary key,
  title text not null,
  url text not null default '',
  description text not null default '',
  created_at timestamptz not null default now()
);

alter table public.internal_resources enable row level security;
create policy "internal_resources: equipo" on public.internal_resources
  for all to authenticated
  using (public.my_role() is not null) with check (public.my_role() is not null);

-- RSC-02: plantillas por miembro (owner null = global); la visibilidad la filtra RLS
alter table public.message_templates
  add column owner_id uuid references public.profiles (id) on delete cascade;

drop policy "templates: equipo lee" on public.message_templates;
create policy "templates: equipo lee" on public.message_templates
  for select to authenticated
  using (public.my_role() is not null and (owner_id is null or owner_id = auth.uid()));
create policy "templates: dueño gestiona las suyas" on public.message_templates
  for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- COM-03: plan de contenido interno — asignación y fecha en las piezas
alter table public.content_pieces
  add column assignee_id uuid references public.profiles (id) on delete set null,
  add column due_date date;

-- ADS-03 (manual): inversión en ads y retorno en los KPIs
create or replace function public.ads_kpis(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_spend numeric; v_leads int; v_ventas numeric;
begin
  if public.my_role() is null then return null; end if;
  select coalesce(sum(amount), 0) into v_spend from public.expenses
  where category = 'ads' and date >= p_from::date and date < p_to::date;
  select count(*) into v_leads from public.leads
  where created_at >= p_from and created_at < p_to;
  select coalesce(sum(amount), 0) into v_ventas from public.payments
  where status = 'pagado' and kind = 'venta' and paid_at >= p_from and paid_at < p_to;
  return jsonb_build_object(
    'spend', v_spend,
    'leads', v_leads,
    'coste_por_lead', case when v_leads > 0 and v_spend > 0 then round(v_spend / v_leads, 2) end,
    'roas', case when v_spend > 0 then round(v_ventas / v_spend, 2) end
  );
end;
$$;

revoke execute on function public.ads_kpis(timestamptz, timestamptz) from anon;

-- Pestañas Tareas y Reuniones para todos los roles, antes de Ajustes
update public.role_tabs set position = 99 where tab_key = 'ajustes';
insert into public.role_tabs (role, tab_key, label, position) values
  ('admin', 'tareas', 'Tareas', 90), ('admin', 'reuniones', 'Reuniones', 91),
  ('comercial', 'tareas', 'Tareas', 90), ('comercial', 'reuniones', 'Reuniones', 91),
  ('coach', 'tareas', 'Tareas', 90), ('coach', 'reuniones', 'Reuniones', 91);
