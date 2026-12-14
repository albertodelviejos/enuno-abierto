-- Migración Harbiz — adapta el modelo de biblioteca de EnUno al de Harbiz para poder
-- importar la de un cliente sin perder nada por el camino.
-- Medido sobre el dump completo (2003 programas, 1055 workouts, 398 ejercicios):
--
--   · La cuenta de Harbiz es un EQUIPO de 5 profesionales y todo el contenido debe verlo
--     el admin, pudiendo filtrar por quién lo creó → columna `author`.
--   · `source_ref` guarda el id de origen para que la importación sea idempotente y
--     re-ejecutable (índice único parcial por cuenta).
--   · En Harbiz un día de programa NO es una sesión: es una lista ordenada de tareas de
--     nueve tipos (cardio 50.924, workout 32.657, programMsg 10.743, bodyStats 8.065,
--     bodyPhoto 7.896, programForm 7.523, videoSession 3.516, nextProgramStart 65,
--     nutrition 24). Los entrenos siguen siendo sesiones —una por entreno, porque hay 29
--     días con dos— y el resto viaja en `tasks`.
--   · Las semanas de Harbiz son siempre de 7 días y su `dayNumber` es global y correlativo
--     (verificado: 0 incoherencias en 8.489 semanas), así que la rejilla semana × día ISO
--     de program_sessions vale tal cual: weekday = ((dayNumber - 1) % 7) + 1.
--   · Máximo 20 semanas por programa → cabe en el check (weeks between 1 and 52) existente.

-- 1. Autoría y trazabilidad ----------------------------------------------------
-- `author` es texto libre (el nombre del profesional en Harbiz), no un FK a profiles: los
-- otros cuatro entrenadores no tienen usuario en esta cuenta de EnUno y puede que nunca lo
-- tengan. Es un filtro de biblioteca, no una relación de permisos.

alter table public.exercises
  add column author text not null default '',
  add column tags text not null default '',
  add column thumbnail_url text not null default '',
  add column source_ref text;

alter table public.routine_templates
  add column author text not null default '',
  add column source_ref text;

alter table public.programs
  add column author text not null default '',
  add column source_ref text;

-- Parcial y por cuenta: en exercises account_id es nullable (catálogo base compartido),
-- y ahí source_ref siempre es null, así que el índice no molesta.
create unique index exercises_source_ref_idx
  on public.exercises (account_id, source_ref) where source_ref is not null;
create unique index routine_templates_source_ref_idx
  on public.routine_templates (account_id, source_ref) where source_ref is not null;
create unique index programs_source_ref_idx
  on public.programs (account_id, source_ref) where source_ref is not null;

create index exercises_author_idx on public.exercises (account_id, author);

-- 2. Biblioteca de cardio ------------------------------------------------------
-- Harbiz tiene una biblioteca de cardio aparte de los ejercicios (22 fichas: "Caminar",
-- "SPINNING"…) y el objetivo concreto va en la tarea del día ("al menos 12.000 pasos"),
-- no en la ficha. Por eso aquí solo vive la ficha; el objetivo va en tasks.

create table public.cardio_templates (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  name text not null,
  description text not null default '',
  image_url text not null default '',
  author text not null default '',
  source_ref text,
  created_at timestamptz not null default now()
);

create index cardio_templates_account_idx on public.cardio_templates (account_id);
create unique index cardio_templates_source_ref_idx
  on public.cardio_templates (account_id, source_ref) where source_ref is not null;

alter table public.cardio_templates enable row level security;

create policy "cardio_templates: equipo lee" on public.cardio_templates
  for select to authenticated using (public.my_role() is not null);
create policy "cardio_templates: coach y admin gestionan" on public.cardio_templates
  for all to authenticated
  using (public.my_role() in ('admin', 'coach'))
  with check (public.my_role() in ('admin', 'coach'));

-- 3. Vídeos formativos ---------------------------------------------------------
-- Los "videoSession" de Harbiz: vídeos propios (YouTube/Vimeo) que se sirven al cliente
-- el día que toca — RPE, tempo, tutoriales. Solo 24 distintos en todo el histórico.

create table public.video_sessions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  title text not null,
  description text not null default '',
  url text not null,
  thumbnail_url text not null default '',
  duration_seconds int,
  author text not null default '',
  source_ref text,
  created_at timestamptz not null default now()
);

create index video_sessions_account_idx on public.video_sessions (account_id);
create unique index video_sessions_source_ref_idx
  on public.video_sessions (account_id, source_ref) where source_ref is not null;

alter table public.video_sessions enable row level security;

create policy "video_sessions: equipo lee" on public.video_sessions
  for select to authenticated using (public.my_role() is not null);
create policy "video_sessions: coach y admin gestionan" on public.video_sessions
  for all to authenticated
  using (public.my_role() in ('admin', 'coach'))
  with check (public.my_role() in ('admin', 'coach'));

-- Frontera de tenant + auto-stamp, con el mismo patrón que la migración 703.
do $$
declare
  t text;
begin
  for t in select unnest(array['cardio_templates', 'video_sessions'])
  loop
    execute format(
      'create policy tenant_isolation on public.%I '
      || 'as restrictive for all to authenticated '
      || 'using (account_id = public.current_account_id())', t);
    execute format(
      'create trigger set_account_id before insert on public.%I '
      || 'for each row execute function public.set_account_id_default()', t);
  end loop;
end $$;

-- 4. Tareas del día ------------------------------------------------------------
-- Lista ordenada de tareas que NO son el entreno. El texto va denormalizado (title/text/
-- url) para que /mi lo pinte sin consultar la biblioteca ni depender de que la ficha siga
-- existiendo — que es exactamente lo que hace Harbiz con cardioText y con el vídeo.
-- ref_id apunta a la ficha (cardio_templates, video_sessions, forms, meal_plans) cuando la
-- hay, para poder navegar del día a la biblioteca.
--
-- [{
--   kind: 'cardio' | 'video' | 'body_stats' | 'body_photo' | 'form' | 'nutrition'
--         | 'next_program',
--   title: text,
--   text: text,           -- objetivo concreto del día ("al menos 12.000 pasos")
--   url: text,            -- vídeo
--   thumbnail_url: text,
--   ref_id: uuid,         -- ficha de biblioteca, si existe
--   at_hour: int          -- hora del día, cuando aplica
-- }]
alter table public.program_sessions add column tasks jsonb not null default '[]';
alter table public.client_sessions add column tasks jsonb not null default '[]';

-- 5. Hora del mensaje programado -----------------------------------------------
-- Harbiz manda cada mensaje a una hora concreta (7.356 a las 9:00, 2.353 a las 10:00, cola
-- hasta las 20:00). El cron /api/cron/mensajes es diario, así que hoy esto es informativo:
-- se conserva el dato para no perderlo y para cuando el cron pase a ser horario.
alter table public.program_messages
  add column send_hour int not null default 9 check (send_hour between 0 and 23);

-- 6. Vistas de resumen para los listados ---------------------------------------
-- Un listado no necesita el jsonb entero: las 912 rutinas de ese cliente son 829 kB de
-- blocks, y las 4036 sesiones 3,5 MB. Estas vistas dan los recuentos ya calculados para
-- que la biblioteca liste sin arrastrar el contenido.
--
-- security_invoker = true es OBLIGATORIO: sin él la vista se ejecuta con los permisos de
-- su propietario (postgres) y se salta la RLS, filtrando datos entre cuentas.

create view public.routine_summaries with (security_invoker = true) as
  select r.id, r.account_id, r.name, r.description, r.tags, r.author, r.source_ref,
         r.created_at,
         jsonb_array_length(r.blocks) as block_count,
         (select coalesce(sum(jsonb_array_length(coalesce(b -> 'exercises', '[]'::jsonb))), 0)
          from jsonb_array_elements(r.blocks) b) as exercise_count
  from public.routine_templates r;

create view public.program_summaries with (security_invoker = true) as
  select p.id, p.account_id, p.name, p.description, p.body_zone, p.weeks, p.author,
         p.source_ref, p.created_at,
         (select count(*) from public.program_sessions s where s.program_id = p.id)
           as session_count,
         (select count(*) from public.program_messages m where m.program_id = p.id)
           as message_count
  from public.programs p;

-- 7. assign_program copia también las tareas ------------------------------------
-- Sin esto, al asignar un programa el cliente recibiría los entrenos pero perdería el
-- cardio, los vídeos y los recordatorios del día.
create or replace function public.assign_program(p_client uuid, p_program uuid, p_start date)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
      insert into public.client_sessions (client_id, assignment_id, date, title, blocks, tasks)
      values (p_client, v_assign, v_date, r.title, r.blocks, r.tasks);
    end if;
  end loop;
  return v_assign;
end;
$function$;
