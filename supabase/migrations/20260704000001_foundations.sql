-- FND-03: roles y perfiles

create type public.app_role as enum ('admin', 'comercial', 'coach');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  role public.app_role not null default 'coach',
  avatar_url text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Rol del usuario autenticado; security definer para evitar recursión en RLS
create function public.my_role()
returns public.app_role
language sql stable security definer set search_path = ''
as $$
  select role from public.profiles where id = auth.uid()
$$;

-- Al crear un usuario en auth se crea su perfil; el primero es admin
create function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    case
      when not exists (select 1 from public.profiles) then 'admin'::public.app_role
      else 'coach'::public.app_role
    end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;

create policy "profiles: equipo ve todos" on public.profiles
  for select to authenticated using (true);

create policy "profiles: editar el propio (sin cambiar rol)" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and role = public.my_role());

create policy "profiles: admin edita todos" on public.profiles
  for update to authenticated
  using (public.my_role() = 'admin')
  with check (true);

-- FND-04: navegación configurable por rol

create table public.role_tabs (
  id bigint generated always as identity primary key,
  role public.app_role not null,
  tab_key text not null,
  label text not null,
  position int not null default 0,
  visible boolean not null default true,
  unique (role, tab_key)
);

alter table public.role_tabs enable row level security;

create policy "role_tabs: equipo lee" on public.role_tabs
  for select to authenticated using (true);

create policy "role_tabs: admin gestiona" on public.role_tabs
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

insert into public.role_tabs (role, tab_key, label, position) values
  ('admin', 'panel', 'Panel', 0),
  ('admin', 'leads', 'Leads', 1),
  ('admin', 'llamadas', 'Llamadas', 2),
  ('admin', 'clientes', 'Clientes', 3),
  ('admin', 'cuadro-mandos', 'Cuadro de mandos', 4),
  ('admin', 'equipo', 'Equipo', 5),
  ('admin', 'ajustes', 'Ajustes', 6),
  ('comercial', 'panel', 'Panel', 0),
  ('comercial', 'leads', 'Leads', 1),
  ('comercial', 'llamadas', 'Llamadas', 2),
  ('comercial', 'ajustes', 'Ajustes', 3),
  ('coach', 'panel', 'Panel', 0),
  ('coach', 'clientes', 'Clientes', 1),
  ('coach', 'ajustes', 'Ajustes', 2);

-- FND-06: notificaciones

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_unread on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;

create policy "notifications: ver las propias" on public.notifications
  for select to authenticated using (user_id = auth.uid());

create policy "notifications: marcar leídas las propias" on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ponytail: cualquier miembro puede notificar a otro (app interna de equipo);
-- endurecer a service-role si algún día hay usuarios no-equipo en auth
create policy "notifications: equipo crea" on public.notifications
  for insert to authenticated with check (true);
