-- Fase 1 paridad coaching (RUT): registro real del cliente por serie.
-- Cada fila es una serie marcada dentro de una sesión; block_index /
-- exercise_index / set_no la anclan a la posición dentro del jsonb blocks.
-- exercise_id se guarda desnormalizado para el historial de marcas por
-- ejercicio aunque la sesión cambie o el bloque sea de texto libre.

create table public.set_logs (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  session_id uuid not null references public.client_sessions (id) on delete cascade,
  exercise_id bigint references public.exercises (id) on delete set null,
  block_index int not null default 0,
  exercise_index int not null default 0,
  set_no int not null check (set_no between 1 and 50),
  reps int check (reps between 0 and 1000),
  weight numeric check (weight >= 0),
  completed boolean not null default true,
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (session_id, block_index, exercise_index, set_no)
);

-- historial de marcas por ejercicio ("¿qué levanté la última vez?")
create index set_logs_history on public.set_logs (client_id, exercise_id, created_at desc);

alter table public.set_logs enable row level security;

create policy "set_logs: coach de su cliente" on public.set_logs
  for all to authenticated
  using (public.can_manage_client(client_id))
  with check (public.can_manage_client(client_id));

create policy "set_logs: cliente ve las suyas" on public.set_logs
  for select to authenticated using (client_id = public.my_client_id());

-- solo puede registrar series de sus propias sesiones
create policy "set_logs: cliente registra las suyas" on public.set_logs
  for insert to authenticated with check (
    client_id = public.my_client_id()
    and exists (
      select 1 from public.client_sessions s
      where s.id = session_id and s.client_id = public.my_client_id()
    )
  );

create policy "set_logs: cliente corrige las suyas" on public.set_logs
  for update to authenticated
  using (client_id = public.my_client_id())
  with check (client_id = public.my_client_id());

create policy "set_logs: cliente borra las suyas" on public.set_logs
  for delete to authenticated using (client_id = public.my_client_id());
