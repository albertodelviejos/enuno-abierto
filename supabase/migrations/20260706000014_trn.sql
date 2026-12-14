-- P1 TRN pendientes: métricas (LIB-04 + TRN-05), formularios periódicos
-- (TRN-06) y control de cargas (TRN-07). TRN-02 (sesiones sueltas) no necesita
-- esquema: patient_sessions ya admite sesiones sin assignment_id.

-- LIB-04: métricas definibles
create table public.metric_defs (
  id bigint generated always as identity primary key,
  name text not null,
  unit text not null default '',
  created_at timestamptz not null default now()
);

alter table public.metric_defs enable row level security;

-- legible por autenticados: el cliente necesita nombre/unidad para sus gráficas
create policy "metric_defs: autenticados leen" on public.metric_defs
  for select to authenticated using (true);
create policy "metric_defs: coach y admin gestionan" on public.metric_defs
  for all to authenticated
  using (public.my_role() in ('admin', 'coach'))
  with check (public.my_role() in ('admin', 'coach'));

insert into public.metric_defs (name, unit) values
  ('Peso corporal', 'kg'),
  ('Dolor medio semanal', '0-10');

-- TRN-05: registros de métricas por cliente (los apunta el coach o el cliente)
create table public.patient_metrics (
  id bigint generated always as identity primary key,
  patient_id uuid not null references public.patients (id) on delete cascade,
  metric_id bigint not null references public.metric_defs (id) on delete cascade,
  date date not null default current_date,
  value numeric not null,
  created_at timestamptz not null default now()
);

create index patient_metrics_series on public.patient_metrics (patient_id, metric_id, date);

alter table public.patient_metrics enable row level security;

create policy "patient_metrics: coach de su cliente" on public.patient_metrics
  for all to authenticated
  using (public.can_manage_patient(patient_id))
  with check (public.can_manage_patient(patient_id));
create policy "patient_metrics: cliente ve las suyas" on public.patient_metrics
  for select to authenticated using (patient_id = public.my_patient_id());
create policy "patient_metrics: cliente registra las suyas" on public.patient_metrics
  for insert to authenticated with check (patient_id = public.my_patient_id());

-- TRN-07: control de cargas — adaptaciones, condiciones y bloqueos
create table public.patient_constraints (
  id bigint generated always as identity primary key,
  patient_id uuid not null references public.patients (id) on delete cascade,
  exercise_id bigint references public.exercises (id) on delete cascade, -- null = general
  kind text not null default 'adaptacion' check (kind in ('adaptacion', 'condicion', 'bloqueo')),
  note text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index patient_constraints_patient on public.patient_constraints (patient_id) where active;

alter table public.patient_constraints enable row level security;

create policy "patient_constraints: coach de su cliente" on public.patient_constraints
  for all to authenticated
  using (public.can_manage_patient(patient_id))
  with check (public.can_manage_patient(patient_id));
create policy "patient_constraints: cliente ve las suyas" on public.patient_constraints
  for select to authenticated using (patient_id = public.my_patient_id());

-- TRN-06: formularios periódicos (reutiliza forms/form_submissions del onboarding)
insert into public.forms (name, kind, fields) values
  ('Check-in semanal', 'checkin', '[
    {"key":"energia","label":"¿Cómo ha sido tu energía esta semana?","type":"select","options":["1 - Muy baja","2","3","4","5 - Muy alta"],"required":true},
    {"key":"sueno","label":"¿Cómo has dormido?","type":"select","options":["Mal","Regular","Bien","Muy bien"],"required":true},
    {"key":"dolor","label":"¿Has tenido dolor? ¿Dónde y cuánto (0-10)?","type":"text","required":false},
    {"key":"comentarios","label":"¿Algo que deba saber tu coach?","type":"textarea","required":false}
  ]'::jsonb),
  ('Pre-optimización', 'pre_optimizacion', '[
    {"key":"que_va_bien","label":"¿Qué está funcionando bien del programa?","type":"textarea","required":true},
    {"key":"que_mejorar","label":"¿Qué cambiarías o mejorarías?","type":"textarea","required":true},
    {"key":"dolor_actual","label":"Dolor actual (dónde y cuánto, 0-10)","type":"text","required":false},
    {"key":"objetivo","label":"Tu objetivo para el próximo bloque","type":"textarea","required":false}
  ]'::jsonb),
  ('Pre-renovación', 'pre_renovacion', '[
    {"key":"satisfaccion","label":"¿Cómo de satisfecho estás con el servicio?","type":"select","options":["1 - Nada","2","3","4","5 - Mucho"],"required":true},
    {"key":"resultados","label":"¿Qué resultados has notado?","type":"textarea","required":true},
    {"key":"seguir","label":"¿Quieres continuar el próximo periodo?","type":"select","options":["Sí","No lo tengo claro","No"],"required":true},
    {"key":"sugerencias","label":"Sugerencias para mejorar","type":"textarea","required":false}
  ]'::jsonb);

-- el cliente envía y consulta sus formularios desde la app
create policy "submissions: cliente crea la suya" on public.form_submissions
  for insert to authenticated with check (patient_id = public.my_patient_id());
create policy "submissions: cliente ve las suyas" on public.form_submissions
  for select to authenticated using (patient_id = public.my_patient_id());
