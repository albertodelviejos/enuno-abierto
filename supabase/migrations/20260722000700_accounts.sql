-- Multi-tenant Fase 1 — Fundación
-- Crea el concepto de "account" (el negocio del coach = tenant), lo ancla en las dos
-- tablas raíz (profiles y clients), y añade el resolvedor de tenant + el access-token
-- hook que inyecta account_id en el JWT. NO toca todavía policies ni tablas de datos.
-- Ver docs/PLAN-MULTITENANT.md §2.

-- 1. Tabla de tenants ---------------------------------------------------------

create table public.accounts (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  slug           text not null unique,            -- subdominio: <slug>.enuno.app
  custom_domain  text unique,                     -- dominio propio (premium)
  logo_url       text,
  primary_color  text,
  plan           text not null default 'standard',
  status         text not null default 'active',  -- active | paused | archived
  created_at     timestamptz not null default now()
);

-- 2. Anclas: account_id en profiles (staff) y clients ------------------------
-- Nullable de momento: el ETL de migración estampa el valor y una migración
-- posterior (Fase 4) lo pasa a NOT NULL una vez cargados los datos.

alter table public.profiles
  add column account_id uuid references public.accounts (id) on delete cascade;

alter table public.clients
  add column account_id uuid references public.accounts (id) on delete cascade;

create index profiles_account_id_idx on public.profiles (account_id);
create index clients_account_id_idx on public.clients (account_id);

-- 3. Resolvedor de tenant -----------------------------------------------------
-- Prioriza el claim del JWT (rápido, lo pone el hook); cae a lookup por
-- profiles/clients para el arranque (antes de refrescar tokens) y contextos de
-- servicio. security definer para poder leer las anclas bajo RLS.

create function public.current_account_id()
returns uuid
language sql stable security definer set search_path to ''
as $$
  select coalesce(
    nullif(auth.jwt() ->> 'account_id', '')::uuid,
    (select account_id from public.profiles where id = auth.uid()),
    (select account_id from public.clients where user_id = auth.uid())
  )
$$;

-- 4. Custom Access Token Hook -------------------------------------------------
-- Supabase lo invoca al emitir cada token: resuelve el account del usuario
-- (staff primero, luego cliente) y lo escribe como claim `account_id`.
-- Debe habilitarse además en config.toml [auth.hook.custom_access_token].

create function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare
  v_uid     uuid := (event ->> 'user_id')::uuid;
  v_account uuid;
  claims    jsonb := event -> 'claims';
begin
  select account_id into v_account from public.profiles where id = v_uid;
  if v_account is null then
    select account_id into v_account from public.clients where user_id = v_uid;
  end if;

  if v_account is not null then
    claims := jsonb_set(claims, '{account_id}', to_jsonb(v_account::text));
    event := jsonb_set(event, '{claims}', claims);
  end if;

  return event;
end;
$$;

-- Permisos del hook: solo el rol de auth puede ejecutarlo.
grant usage on schema public to supabase_auth_admin;
grant execute on function public.custom_access_token_hook to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook from authenticated, anon, public;

-- 5. RLS de la propia tabla accounts -----------------------------------------
-- ENABLE (no FORCE): los security definer (p.ej. el futuro get_branding_by_slug,
-- que lee cualquier account pre-login) deben poder saltarse la RLS aquí.

alter table public.accounts enable row level security;

create policy "accounts: ver la propia" on public.accounts
  for select to authenticated
  using (id = public.current_account_id());

create policy "accounts: admin gestiona la suya" on public.accounts
  for all to authenticated
  using (id = public.current_account_id() and public.my_role() = 'admin')
  with check (id = public.current_account_id() and public.my_role() = 'admin');
