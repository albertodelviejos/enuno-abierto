-- Cambio de paradigma del seguimiento: la estructura la define el admin por
-- programa (plan_checkpoints, estática) y cada cliente del programa rellena
-- esos hitos (client_checkins pasa a ser el relleno de un checkpoint).
create table public.plan_checkpoints (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  position int not null check (position >= 1),
  kind text not null default 'control'
    check (kind in ('control', 'cambio_bloque', 'llamada', 'renovacion', 'final')),
  title text not null default '',
  unique (plan_id, position)
);
create index plan_checkpoints_plan on public.plan_checkpoints (plan_id);

alter table public.plan_checkpoints enable row level security;

create policy "plan_checkpoints: equipo lee" on public.plan_checkpoints
  for select to authenticated
  using (public.my_role() is not null);

create policy "plan_checkpoints: admin gestiona" on public.plan_checkpoints
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

create policy "plan_checkpoints: cliente ve su plan" on public.plan_checkpoints
  for select to authenticated
  using (
    exists (
      select 1 from public.clients c
      where c.id = public.my_client_id()
        and c.plan_id = plan_checkpoints.plan_id
    )
  );

-- Recrear el relleno: una fila por (cliente, checkpoint). El modelo anterior
-- (controles sueltos numerados) se descarta; solo existía una fila de prueba.
drop table public.client_checkins;

create table public.client_checkins (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  checkpoint_id uuid not null references public.plan_checkpoints (id) on delete cascade,
  date date not null default current_date,
  result text not null default '',
  block_results text not null default '',
  rating int check (rating between 1 and 10),
  new_objective text not null default '',
  created_at timestamptz not null default now(),
  unique (client_id, checkpoint_id)
);
create index client_checkins_client on public.client_checkins (client_id);

alter table public.client_checkins enable row level security;

create policy "client_checkins: coach de su cliente" on public.client_checkins
  for all to authenticated
  using (public.can_manage_client(client_id))
  with check (public.can_manage_client(client_id));

create policy "client_checkins: cliente ve los suyos" on public.client_checkins
  for select to authenticated
  using (client_id = public.my_client_id());
