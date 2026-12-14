-- Fase 4 paridad reservas (RSV-01): sesiones grupales con aforo.
--
-- Tabla nueva y no reutilizamos appointments: aquella modela la cita 1:1
-- lead<->closer de la agenda pública (lead_id not null, unique closer+hora,
-- RLS solo comercial) y las group_sessions son N clientes por sesión con
-- aforo, asistencia y lista de espera. Mezclar ambos dominios obligaría a
-- relajar los checks y las policies del embudo comercial.
--
-- Recurrencia semanal: las repeticiones se materializan al crearlas (una fila
-- por ocurrencia) compartiendo series_id; sin cron generador.

create table public.group_sessions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  kind text not null default 'presencial' check (kind in ('presencial', 'online')),
  location text not null default '',   -- sitio (presencial)
  meet_link text not null default '',  -- enlace (online); solo lo ven los reservados
  coach_id uuid not null references public.profiles (id),
  -- visibilidad: null = todos los clientes activos; si no, solo los que
  -- tengan ese programa activo asignado
  program_id uuid references public.programs (id) on delete set null,
  starts_at timestamptz not null,
  duration_min int not null default 60 check (duration_min > 0),
  capacity int not null default 10 check (capacity > 0),
  series_id uuid,
  canceled_at timestamptz,
  created_at timestamptz not null default now()
);

create index group_sessions_starts on public.group_sessions (starts_at);
create index group_sessions_series on public.group_sessions (series_id)
  where series_id is not null;

-- Reglas configurables de reserva (singleton, como landing_config)
create table public.booking_settings (
  id int primary key default 1 check (id = 1),
  min_cancel_hours int not null default 12 check (min_cancel_hours >= 0),
  reminder_hours int not null default 24 check (reminder_hours >= 1),
  book_ahead_days int not null default 30 check (book_ahead_days >= 1)
);

insert into public.booking_settings (id) values (1);

alter table public.group_sessions enable row level security;
alter table public.booking_settings enable row level security;

create policy "group_sessions: equipo lee" on public.group_sessions
  for select to authenticated using (public.my_role() is not null);
-- (la policy de lectura del cliente vive en 20260716000402: referencia a
--  session_bookings, que aún no existe aquí)
create policy "group_sessions: coach y admin crean" on public.group_sessions
  for insert to authenticated
  with check (public.my_role() in ('admin', 'coach'));
create policy "group_sessions: responsable o admin edita" on public.group_sessions
  for update to authenticated
  using (coach_id = auth.uid() or public.my_role() = 'admin')
  with check (coach_id = auth.uid() or public.my_role() = 'admin');
create policy "group_sessions: responsable o admin borra" on public.group_sessions
  for delete to authenticated
  using (coach_id = auth.uid() or public.my_role() = 'admin');

create policy "booking_settings: autenticados leen" on public.booking_settings
  for select to authenticated using (true);
create policy "booking_settings: admin edita" on public.booking_settings
  for update to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');
