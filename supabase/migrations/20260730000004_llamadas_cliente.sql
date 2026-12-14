-- Llamadas con el cliente: la transcripción y lo que se sacó de ella.
--
-- El coach ya tenía un sitio para la valoración inicial (clients.anamnesis, que la IA
-- redacta a partir de la transcripción de la videollamada), pero es un campo único que se
-- sobrescribe. El seguimiento es otra cosa: una llamada al mes durante seis meses, y el
-- valor está en la serie — qué se acordó en marzo y si se cumplió en abril.
--
-- Se guarda la transcripción entera, no solo el resumen: es la fuente, y el resumen se
-- puede volver a generar (mejor prompt, otro enfoque) mientras exista el original.
--
-- No la ve el cliente. Son las notas de trabajo del coach sobre una conversación, con
-- observaciones que no siempre se comparten ("a vigilar", "señales de alerta").

create table public.client_calls (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  date date not null default current_date,
  title text not null default '',
  transcript text not null default '',
  summary text not null default '',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index client_calls_cliente on public.client_calls (client_id, date desc);

alter table public.client_calls enable row level security;

create policy "client_calls: coach de su cliente" on public.client_calls
  for all to authenticated
  using (public.can_manage_client(client_id))
  with check (public.can_manage_client(client_id));

-- Frontera de tenant + auto-stamp, con el patrón de la migración 703.
create policy tenant_isolation on public.client_calls
  as restrictive for all to authenticated
  using (account_id = public.current_account_id());

create trigger set_account_id before insert on public.client_calls
  for each row execute function public.set_account_id_default();
