-- CHT2-06: suscripciones Web Push de la PWA del cliente.
--
-- Una fila por navegador/dispositivo suscrito (endpoint único). Cada usuario
-- autenticado gestiona solo las suyas desde /mi; el envío lo hace el servidor
-- con la service role (bypassa RLS), que además borra las expiradas (404/410).

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- URL del push service del navegador; identifica el dispositivo suscrito
  endpoint text not null unique,
  -- claves de cifrado del mensaje (Web Push / RFC 8291)
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index push_subscriptions_user on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

create policy "push_subscriptions: las propias" on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());
create policy "push_subscriptions: alta de las propias" on public.push_subscriptions
  for insert to authenticated with check (user_id = auth.uid());
-- upsert por endpoint: el navegador puede renovar claves del mismo endpoint
create policy "push_subscriptions: renovar las propias" on public.push_subscriptions
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
create policy "push_subscriptions: baja de las propias" on public.push_subscriptions
  for delete to authenticated using (user_id = auth.uid());
