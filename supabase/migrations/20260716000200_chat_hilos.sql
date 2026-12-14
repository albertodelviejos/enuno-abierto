-- Fase 2 paridad coaching (CHT2-01/02): chat coach<->cliente con hilos.
--
-- Modelo nuevo separado del chat interno de equipo (chat_messages):
--   chat_threads          hilo 'directo' (1:1 con un cliente) o 'grupo'
--                         (comunidad privada de un programa de entreno)
--   chat_thread_messages  mensajes (texto y/o adjunto en Storage)
--   chat_reads            última lectura por usuario e hilo (badge no leídos)
--
-- El chat 1:1 embrionario de chat_messages (canal 'cliente:<id>') queda
-- como legado; no se migra automáticamente (ponytail: script de backfill si
-- algún cliente lo usó de verdad).

create type public.chat_thread_kind as enum ('directo', 'grupo');

create table public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  kind public.chat_thread_kind not null default 'directo',
  client_id uuid references public.clients (id) on delete cascade,
  program_id uuid references public.programs (id) on delete cascade,
  title text not null default '',
  created_at timestamptz not null default now(),
  check (
    (kind = 'directo' and client_id is not null and program_id is null)
    or (kind = 'grupo' and program_id is not null and client_id is null)
  ),
  unique (client_id),
  unique (program_id)
);

create table public.chat_thread_messages (
  id bigint generated always as identity primary key,
  thread_id uuid not null references public.chat_threads (id) on delete cascade,
  -- auth.users y no profiles: el autor puede ser un cliente sin perfil de equipo
  author_id uuid not null references auth.users (id) on delete cascade,
  body text not null default '',
  -- ruta dentro del bucket 'adjuntos-chat' ('<thread_id>/<fichero>')
  attachment_path text not null default '',
  attachment_kind text not null default ''
    check (attachment_kind in ('', 'imagen', 'audio', 'documento')),
  created_at timestamptz not null default now(),
  check (body <> '' or attachment_path <> '')
);

create index chat_thread_messages_thread
  on public.chat_thread_messages (thread_id, created_at desc);

create table public.chat_reads (
  thread_id uuid not null references public.chat_threads (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (thread_id, user_id)
);

-- ¿Puede el usuario actual participar en el hilo?
--   equipo: directo -> coach del cliente o admin; grupo -> todo el equipo
--   cliente: directo -> su propio hilo; grupo -> programa activo asignado
create function public.can_access_thread(p_thread uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.chat_threads t
    where t.id = p_thread
      and (
        (t.kind = 'directo' and public.can_manage_client(t.client_id))
        or (t.kind = 'grupo' and public.my_role() is not null)
        or (t.kind = 'directo' and t.client_id = public.my_client_id())
        or (t.kind = 'grupo' and exists (
          select 1 from public.client_programs cp
          where cp.program_id = t.program_id
            and cp.client_id = public.my_client_id()
            and cp.active
        ))
      )
  )
$$;

alter table public.chat_threads enable row level security;
alter table public.chat_thread_messages enable row level security;
alter table public.chat_reads enable row level security;

create policy "chat_threads: participantes leen" on public.chat_threads
  for select to authenticated using (public.can_access_thread(id));
create policy "chat_threads: equipo crea" on public.chat_threads
  for insert to authenticated
  with check (
    public.my_role() is not null
    and (kind = 'grupo' or public.can_manage_client(client_id))
  );
create policy "chat_threads: admin borra" on public.chat_threads
  for delete to authenticated using (public.my_role() = 'admin');

create policy "chat_thread_messages: participantes leen" on public.chat_thread_messages
  for select to authenticated using (public.can_access_thread(thread_id));
create policy "chat_thread_messages: cada uno escribe como él mismo" on public.chat_thread_messages
  for insert to authenticated
  with check (author_id = auth.uid() and public.can_access_thread(thread_id));

create policy "chat_reads: las propias" on public.chat_reads
  for select to authenticated using (user_id = auth.uid());
create policy "chat_reads: marcar leído lo propio" on public.chat_reads
  for insert to authenticated
  with check (user_id = auth.uid() and public.can_access_thread(thread_id));
create policy "chat_reads: actualizar lo propio" on public.chat_reads
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Hilo directo del cliente autenticado (lo crea si no existe: es suyo)
create function public.my_direct_thread()
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_client uuid := public.my_client_id();
  v_thread uuid;
begin
  if v_client is null then
    return null;
  end if;
  select id into v_thread from public.chat_threads where client_id = v_client;
  if v_thread is null then
    insert into public.chat_threads (kind, client_id)
    values ('directo', v_client)
    returning id into v_thread;
  end if;
  return v_thread;
end;
$$;

-- Hilo directo de un cliente, para el equipo (lo crea si no existe)
create function public.direct_thread(p_client uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_thread uuid;
begin
  if not public.can_manage_client(p_client) then
    raise exception 'No autorizado';
  end if;
  select id into v_thread from public.chat_threads where client_id = p_client;
  if v_thread is null then
    insert into public.chat_threads (kind, client_id)
    values ('directo', p_client)
    returning id into v_thread;
  end if;
  return v_thread;
end;
$$;

-- Total de mensajes sin leer del usuario actual (badge de la nav)
create function public.my_unread_messages()
returns bigint
language sql stable security definer set search_path = ''
as $$
  select count(*)
  from public.chat_thread_messages m
  where m.author_id <> auth.uid()
    and m.created_at > coalesce(
      (select r.last_read_at from public.chat_reads r
       where r.thread_id = m.thread_id and r.user_id = auth.uid()),
      'epoch'::timestamptz)
    and public.can_access_thread(m.thread_id)
$$;

-- Sin leer por hilo (bandeja del panel)
create function public.my_unread_by_thread()
returns table (thread_id uuid, unread bigint)
language sql stable security definer set search_path = ''
as $$
  select m.thread_id, count(*)
  from public.chat_thread_messages m
  where m.author_id <> auth.uid()
    and m.created_at > coalesce(
      (select r.last_read_at from public.chat_reads r
       where r.thread_id = m.thread_id and r.user_id = auth.uid()),
      'epoch'::timestamptz)
    and public.can_access_thread(m.thread_id)
  group by m.thread_id
$$;

-- Nombres de los participantes de un hilo. El cliente no puede leer profiles
-- ni las fichas de otros clientes: esta función expone solo el nombre.
create function public.thread_member_names(p_thread uuid)
returns table (user_id uuid, name text)
language sql stable security definer set search_path = ''
as $$
  select x.user_id, x.name from (
    select p.id as user_id, p.full_name as name from public.profiles p
    union
    select c.user_id, c.full_name from public.clients c
    join public.chat_threads t on t.id = p_thread
    where c.user_id is not null
      and (
        c.id = t.client_id
        or exists (
          select 1 from public.client_programs cp
          where cp.client_id = c.id and cp.program_id = t.program_id and cp.active
        )
      )
  ) x
  where public.can_access_thread(p_thread)
$$;

revoke execute on function public.can_access_thread(uuid) from anon;
revoke execute on function public.my_direct_thread() from anon;
revoke execute on function public.direct_thread(uuid) from anon;
revoke execute on function public.my_unread_messages() from anon;
revoke execute on function public.my_unread_by_thread() from anon;
revoke execute on function public.thread_member_names(uuid) from anon;

-- Realtime para el directo (las suscripciones respetan RLS)
alter publication supabase_realtime add table public.chat_thread_messages;

-- Pestaña Mensajes en el panel (nav data-driven): tras Clientes
update public.role_tabs set position = position + 1
  where role = 'admin' and position >= 4 and position < 90;
insert into public.role_tabs (role, tab_key, label, position)
  values ('admin', 'mensajes', 'Mensajes', 4);

update public.role_tabs set position = position + 1
  where role = 'coach' and position >= 2 and position < 90;
insert into public.role_tabs (role, tab_key, label, position)
  values ('coach', 'mensajes', 'Mensajes', 2);
