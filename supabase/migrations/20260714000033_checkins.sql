-- Seguimiento de cliente: traslada la parrilla de controles del sheet del
-- coach. El cliente gana objetivo y "programado hasta"; cada control es una
-- fila con resultado en texto y, en los hitos (cambio de bloque / final),
-- resultados acumulados, nota 1-10 y nuevo objetivo.
alter table public.clients
  add column objective text not null default '',
  add column programmed_until date;

create table public.client_checkins (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  number int not null check (number >= 1),
  date date not null default current_date,
  kind text not null default 'control'
    check (kind in ('control', 'cambio_bloque', 'llamada', 'renovacion', 'final')),
  result text not null default '',
  block_results text not null default '',
  rating int check (rating between 1 and 10),
  new_objective text not null default '',
  created_at timestamptz not null default now(),
  unique (client_id, number)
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
