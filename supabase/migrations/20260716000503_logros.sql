-- Fase 5 (RET-04): logros automáticos (gamificación).
--
-- Catálogo estable (achievement_defs, id = slug que usa el evaluador) y
-- desbloqueos por cliente. El desbloqueo lo calcula el cron diario
-- /api/cron/logros vía evaluate_achievements(): la evaluación en cron
-- (y no con triggers) se decide porque las señales cruzan cuatro tablas
-- calientes (client_sessions, client_checkins, session_bookings) y la racha
-- semanal necesita ventanas que un trigger por fila no puede evaluar bien;
-- a cambio, el desbloqueo tiene granularidad de un día, suficiente aquí.
-- on conflict do nothing hace la pasada idempotente.

create table public.achievement_defs (
  id text primary key, -- slug estable referenciado por evaluate_achievements
  title text not null,
  description text not null default '',
  icon text not null default '🏆',
  position int not null default 0
);

alter table public.achievement_defs enable row level security;

create policy "achievement_defs: todos leen" on public.achievement_defs
  for select to authenticated using (true);

create policy "achievement_defs: admin gestiona" on public.achievement_defs
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

insert into public.achievement_defs (id, title, description, icon, position) values
  ('primer_entreno', 'Primer entreno', 'Completa tu primera sesión de entrenamiento', '🥇', 1),
  ('entrenos_10', '10 entrenos', 'Completa 10 sesiones de entrenamiento', '💪', 2),
  ('entrenos_50', '50 entrenos', 'Completa 50 sesiones de entrenamiento', '🔥', 3),
  ('entrenos_100', '100 entrenos', 'Completa 100 sesiones de entrenamiento', '🏆', 4),
  ('racha_4_semanas', 'Racha de 4 semanas', 'Entrena al menos una vez por semana durante 4 semanas seguidas', '📅', 5),
  ('primer_checkin', 'Primer check-in', 'Completa tu primer check-in de seguimiento', '✅', 6),
  ('checkins_10', '10 check-ins', 'Completa 10 check-ins de seguimiento', '📋', 7),
  ('grupales_5', '5 sesiones grupales', 'Asiste a 5 sesiones grupales', '🤝', 8),
  ('grupales_25', '25 sesiones grupales', 'Asiste a 25 sesiones grupales', '👥', 9);

create table public.client_achievements (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  achievement_id text not null references public.achievement_defs (id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  unique (client_id, achievement_id)
);

create index client_achievements_client on public.client_achievements (client_id);

alter table public.client_achievements enable row level security;

-- escribe solo el cron (service role)
create policy "client_achievements: coach de su cliente" on public.client_achievements
  for select to authenticated
  using (public.can_manage_client(client_id));

create policy "client_achievements: cliente ve los suyos" on public.client_achievements
  for select to authenticated
  using (client_id = public.my_client_id());

create function public.evaluate_achievements()
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v int;
  total int := 0;
begin
  -- entrenos completados: primero y volumen (10/50/100)
  with counts as (
    select s.client_id, count(*) as n
    from public.client_sessions s
    where s.status = 'completada'
    group by s.client_id
  )
  insert into public.client_achievements (client_id, achievement_id)
  select c.client_id, a.id
  from counts c
  join (values ('primer_entreno', 1), ('entrenos_10', 10),
               ('entrenos_50', 50), ('entrenos_100', 100)) as a (id, min_n)
    on c.n >= a.min_n
  on conflict do nothing;
  get diagnostics v = row_count;
  total := total + v;

  -- racha: las 4 semanas completas anteriores, todas con >= 1 entreno
  with weeks as (
    select s.client_id, date_trunc('week', s.date)::date as w
    from public.client_sessions s
    where s.status = 'completada' and s.date >= current_date - 42
    group by 1, 2
  )
  insert into public.client_achievements (client_id, achievement_id)
  select w.client_id, 'racha_4_semanas'
  from weeks w
  where w.w in (
    select date_trunc('week', current_date)::date - (k * 7)
    from generate_series(1, 4) k
  )
  group by w.client_id
  having count(distinct w.w) = 4
  on conflict do nothing;
  get diagnostics v = row_count;
  total := total + v;

  -- check-ins de seguimiento
  with counts as (
    select k.client_id, count(*) as n
    from public.client_checkins k
    group by k.client_id
  )
  insert into public.client_achievements (client_id, achievement_id)
  select c.client_id, a.id
  from counts c
  join (values ('primer_checkin', 1), ('checkins_10', 10)) as a (id, min_n)
    on c.n >= a.min_n
  on conflict do nothing;
  get diagnostics v = row_count;
  total := total + v;

  -- asistencia a sesiones grupales
  with counts as (
    select b.client_id, count(*) as n
    from public.session_bookings b
    where b.status = 'asistio'
    group by b.client_id
  )
  insert into public.client_achievements (client_id, achievement_id)
  select c.client_id, a.id
  from counts c
  join (values ('grupales_5', 5), ('grupales_25', 25)) as a (id, min_n)
    on c.n >= a.min_n
  on conflict do nothing;
  get diagnostics v = row_count;
  total := total + v;

  return total;
end;
$$;

revoke execute on function public.evaluate_achievements() from anon, authenticated;
