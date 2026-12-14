-- Tareas del día: registro de lo que no tiene ya su propia tabla.
--
-- Un día de programa trae tareas de siete tipos, y casi todas se apoyan en algo que
-- EnUno ya tiene, así que NO se guarda aquí si están hechas: se deriva del dato real y
-- no hay dos verdades sobre lo mismo.
--
--   body_stats  → hay fila en client_metrics con esa fecha
--   body_photo  → hay fila en progress_photos con esa fecha
--   form        → su form_requests.submitted_at está relleno
--   nutrition   → el cliente tiene su meal_plan activo
--
-- Los que no tienen respaldo son el cardio (el tipo MÁS frecuente: 3672 de las 5746
-- tareas importadas) y el "visto" de un vídeo formativo. Para esos dos, esta tabla.

create table public.client_task_logs (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.accounts (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  session_id uuid not null references public.client_sessions (id) on delete cascade,
  -- posición de la tarea dentro de client_sessions.tasks
  task_index int not null check (task_index >= 0 and task_index < 50),
  kind text not null default '',
  done_at timestamptz not null default now(),
  unique (session_id, task_index)
);

create index client_task_logs_cliente on public.client_task_logs (client_id, done_at desc);

alter table public.client_task_logs enable row level security;

create policy "client_task_logs: coach de su cliente" on public.client_task_logs
  for all to authenticated
  using (public.can_manage_client(client_id))
  with check (public.can_manage_client(client_id));

create policy "client_task_logs: cliente ve las suyas" on public.client_task_logs
  for select to authenticated using (client_id = public.my_client_id());

-- solo puede marcar tareas de sus propias sesiones
create policy "client_task_logs: cliente marca las suyas" on public.client_task_logs
  for insert to authenticated with check (
    client_id = public.my_client_id()
    and exists (
      select 1 from public.client_sessions s
      where s.id = session_id and s.client_id = public.my_client_id()
    )
  );

create policy "client_task_logs: cliente desmarca las suyas" on public.client_task_logs
  for delete to authenticated using (client_id = public.my_client_id());

-- Frontera de tenant + auto-stamp, con el patrón de la migración 703.
create policy tenant_isolation on public.client_task_logs
  as restrictive for all to authenticated
  using (account_id = public.current_account_id());

create trigger set_account_id before insert on public.client_task_logs
  for each row execute function public.set_account_id_default();
