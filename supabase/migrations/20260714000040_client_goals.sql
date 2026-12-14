-- Objetivos medibles por cliente: dinámicos (cada cliente define los suyos)
-- pero siempre numéricos: valor inicial -> valor objetivo, con valor actual
-- para seguir el progreso. Convive con clients.objective (texto libre).
create table public.client_goals (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null,
  unit text not null default '',
  start_value numeric(10, 2) not null,
  current_value numeric(10, 2),
  target_value numeric(10, 2) not null,
  created_at timestamptz not null default now()
);
create index client_goals_client on public.client_goals (client_id);

alter table public.client_goals enable row level security;

create policy "client_goals: coach de su cliente" on public.client_goals
  for all to authenticated
  using (public.can_manage_client(client_id))
  with check (public.can_manage_client(client_id));

create policy "client_goals: cliente ve los suyos" on public.client_goals
  for select to authenticated
  using (client_id = public.my_client_id());
