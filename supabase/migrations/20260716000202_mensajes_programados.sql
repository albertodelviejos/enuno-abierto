-- Fase 2 (CHT2-05): mensajes programados por fase de programa.
--
-- Complementa programs.week_messages (banner semanal en /mi): estos se
-- entregan como mensaje de chat en el hilo directo del cliente, el día
-- (semana + día ISO) que le toca según su asignación activa.
-- Los materializa el cron /api/cron/mensajes (service role, diario);
-- program_message_sends evita duplicados si el cron se relanza.

create table public.program_messages (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id) on delete cascade,
  week int not null check (week >= 1),
  weekday int not null check (weekday between 1 and 7), -- 1 = lunes … 7 = domingo
  body text not null,
  created_at timestamptz not null default now()
);

create index program_messages_program
  on public.program_messages (program_id, week, weekday);

create table public.program_message_sends (
  id bigint generated always as identity primary key,
  program_message_id uuid not null references public.program_messages (id) on delete cascade,
  assignment_id uuid not null references public.client_programs (id) on delete cascade,
  sent_at timestamptz not null default now(),
  unique (program_message_id, assignment_id)
);

alter table public.program_messages enable row level security;
alter table public.program_message_sends enable row level security;

create policy "program_messages: equipo gestiona" on public.program_messages
  for all to authenticated
  using (public.my_role() is not null)
  with check (public.my_role() is not null);

-- Solo lectura para el equipo; escribe el cron con service role
create policy "program_message_sends: equipo lee" on public.program_message_sends
  for select to authenticated using (public.my_role() is not null);
