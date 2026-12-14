-- Cada punto del seguimiento registra el valor de los objetivos medibles del
-- cliente en ese momento (histórico por control). client_id va denormalizado
-- para que las policies sigan el patrón can_manage_client.
create table public.checkin_goal_values (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  checkin_id uuid not null references public.client_checkins (id) on delete cascade,
  goal_id uuid not null references public.client_goals (id) on delete cascade,
  value numeric(10, 2) not null,
  unique (checkin_id, goal_id)
);
create index checkin_goal_values_client on public.checkin_goal_values (client_id);

alter table public.checkin_goal_values enable row level security;

create policy "checkin_goal_values: coach de su cliente" on public.checkin_goal_values
  for all to authenticated
  using (public.can_manage_client(client_id))
  with check (public.can_manage_client(client_id));

create policy "checkin_goal_values: cliente ve los suyos" on public.checkin_goal_values
  for select to authenticated
  using (client_id = public.my_client_id());
