-- Fase 3 paridad nutrición (NUT-05): registro diario de cumplimiento.
-- Una fila = una comida del plan marcada en una fecha (el cliente marca lo
-- que ha cumplido hoy; el coach lo ve en la ficha). Mismo patrón de permisos
-- que set_logs: el coach gestiona, el cliente registra solo lo suyo.

create table public.meal_logs (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  meal_id uuid not null references public.meals (id) on delete cascade,
  date date not null default current_date,
  done boolean not null default true,
  note text not null default '',
  created_at timestamptz not null default now(),
  unique (client_id, meal_id, date)
);
create index meal_logs_client_date on public.meal_logs (client_id, date desc);

alter table public.meal_logs enable row level security;

create policy "meal_logs: coach de su cliente" on public.meal_logs
  for all to authenticated
  using (public.can_manage_client(client_id))
  with check (public.can_manage_client(client_id));

create policy "meal_logs: cliente ve los suyos" on public.meal_logs
  for select to authenticated using (client_id = public.my_client_id());

-- solo puede registrar comidas de un plan asignado a él
create policy "meal_logs: cliente registra los suyos" on public.meal_logs
  for insert to authenticated with check (
    client_id = public.my_client_id()
    and public.is_my_meal_plan(public.meal_plan_of_meal(meal_id))
  );

create policy "meal_logs: cliente corrige los suyos" on public.meal_logs
  for update to authenticated
  using (client_id = public.my_client_id())
  with check (client_id = public.my_client_id());

create policy "meal_logs: cliente borra los suyos" on public.meal_logs
  for delete to authenticated using (client_id = public.my_client_id());
