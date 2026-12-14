-- ONB: constructor de formularios, onboarding público y contrato con firma

-- fields: [{ key, label, type: text|textarea|number|select|checkbox, options: [], required }]
create table public.forms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'custom', -- onboarding | checkin | custom
  fields jsonb not null default '[]',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.form_submissions (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.forms (id) on delete cascade,
  patient_id uuid not null references public.patients (id) on delete cascade,
  answers jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index form_submissions_patient on public.form_submissions (patient_id);

-- ponytail: la firma se guarda como data URL png en texto; mover a Storage si pesa
create table public.contracts (
  patient_id uuid primary key references public.patients (id) on delete cascade,
  dni text not null,
  signature text not null,
  contract_text text not null,
  signed_at timestamptz not null default now()
);

alter table public.patients
  add column tax_name text not null default '',
  add column tax_id text not null default '',
  add column tax_address text not null default '';

alter table public.forms enable row level security;
alter table public.form_submissions enable row level security;
alter table public.contracts enable row level security;

create policy "forms: equipo lee" on public.forms
  for select to authenticated using (true);
create policy "forms: coach y admin gestionan" on public.forms
  for all to authenticated
  using (public.my_role() in ('admin', 'coach'))
  with check (public.my_role() in ('admin', 'coach'));

create policy "submissions: coach de su cliente" on public.form_submissions
  for all to authenticated
  using (public.can_manage_patient(patient_id))
  with check (public.can_manage_patient(patient_id));

create policy "contracts: coach de su cliente lee" on public.contracts
  for select to authenticated
  using (public.can_manage_patient(patient_id));

-- Contenido editable del contrato (texto legal) en landing_config bajo la clave contract
update public.landing_config
set data = data || '{"contract": "CONTRATO DE PRESTACIÓN DE SERVICIOS\n\nEntre el cliente firmante y la empresa, se acuerda la prestación del programa contratado bajo las siguientes condiciones:\n\n1. El servicio incluye la programación del entrenamiento, el seguimiento y el soporte descritos en el programa contratado.\n2. El cliente declara encontrarse en condiciones de salud adecuadas para la práctica de ejercicio físico y se compromete a informar de cualquier cambio relevante.\n3. Los pagos realizados no son reembolsables una vez iniciado el servicio.\n4. Los datos personales y de salud se tratarán conforme al RGPD con la única finalidad de prestar el servicio.\n\nCon la firma de este documento el cliente acepta las condiciones anteriores."}'::jsonb
where id = 1;

-- Formulario de onboarding por defecto
insert into public.forms (name, kind, fields) values (
  'Onboarding inicial',
  'onboarding',
  '[
    {"key": "objetivo", "label": "¿Cuál es tu objetivo principal?", "type": "textarea", "required": true},
    {"key": "historial", "label": "Lesiones o dolores actuales y pasados", "type": "textarea", "required": true},
    {"key": "experiencia", "label": "¿Cuánto tiempo llevas entrenando?", "type": "text", "required": false},
    {"key": "dias", "label": "¿Cuántos días puedes entrenar por semana?", "type": "select", "options": ["1-2", "3-4", "5+"], "required": true},
    {"key": "material", "label": "¿Entrenas en box/gimnasio o en casa?", "type": "text", "required": false}
  ]'::jsonb
);

insert into public.message_templates (context, label, body) values
  ('onboarding', 'Enviar onboarding', 'Hola {{lead.nombre}} 👋 ¡Bienvenido/a! Para empezar necesito que rellenes tu cuestionario inicial y firmes el contrato de servicios (2 minutos): {{onboarding.link}} — En cuanto lo tengas, tu coach prepara tu programa 💪');
