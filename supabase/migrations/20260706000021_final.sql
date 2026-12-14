-- Remates finales: impersonación auditada (EQP-03) y chat con clientes (CHT-02)

-- EQP-03: registro de cada impersonación
create table public.impersonations (
  id bigint generated always as identity primary key,
  admin_id uuid not null references public.profiles (id) on delete cascade,
  target_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.impersonations enable row level security;
create policy "impersonations: admin" on public.impersonations
  for all to authenticated
  using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

-- CHT-02: el autor puede ser un cliente (sin perfil de equipo)
alter table public.chat_messages
  drop constraint chat_messages_author_id_fkey,
  add constraint chat_messages_author_id_fkey
    foreign key (author_id) references auth.users (id) on delete cascade;

-- canal del cliente: 'cliente:<patient_id>'
create policy "chat: cliente lee su canal" on public.chat_messages
  for select to authenticated
  using (channel = 'cliente:' || public.my_patient_id()::text);
create policy "chat: cliente escribe en su canal" on public.chat_messages
  for insert to authenticated
  with check (
    channel = 'cliente:' || public.my_patient_id()::text
    and author_id = auth.uid()
  );
