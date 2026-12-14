-- Multi-tenant Fase 1 — Helpers de autorización tenant-aware + onboarding por invitación
-- Los RPCs security definer son propiedad de postgres → saltan RLS. La mayoría delega la
-- autorización en can_manage_client / can_manage_meal_plan, así que blindar esos helpers
-- cierra la fuga en cascada. El peligro concreto: la rama my_role() = 'admin' era global;
-- un admin del tenant A podía gestionar clientes/planes del tenant B.

-- 1. can_manage_client: añade el guard de tenant --------------------------------
-- (coach_id = auth.uid() ya implica mismo tenant; el guard cubre la rama admin)
create or replace function public.can_manage_client(p_patient uuid)
 returns boolean
 language sql stable security definer set search_path to ''
as $function$
  select exists (
    select 1 from public.clients p
    where p.id = p_patient
      and p.account_id = public.current_account_id()
      and (p.coach_id = auth.uid() or public.my_role() = 'admin')
  );
$function$;

-- 2. can_manage_meal_plan: guard de tenant en la rama plantilla (client_id null) --
create or replace function public.can_manage_meal_plan(p_plan uuid)
 returns boolean
 language sql stable security definer set search_path to ''
as $function$
  select exists (
    select 1 from public.meal_plans mp
    where mp.id = p_plan
      and (
        (mp.client_id is null
          and mp.account_id = public.current_account_id()
          and public.my_role() in ('admin', 'coach'))
        or public.can_manage_client(mp.client_id)
      )
  )
$function$;

-- 3. Onboarding de staff por invitación ----------------------------------------
-- Se acaba el "primer usuario = admin": el account y el rol de un staff salen de una
-- invitación creada por el admin de ese account (o por el provisioning al dar de alta un
-- coach nuevo). Los clientes siguen enlazándose por email (su account ya está en su fila).

create table public.account_invites (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.accounts (id) on delete cascade,
  email       text not null,
  role        public.app_role not null default 'coach',
  created_at  timestamptz not null default now(),
  accepted_at timestamptz
);
create index account_invites_email_idx on public.account_invites (lower(email));
create index account_invites_account_id_idx on public.account_invites (account_id);

alter table public.account_invites enable row level security;

-- frontera dura de tenant (coherente con la migración 703) + auto-stamp del account
create policy tenant_isolation on public.account_invites
  as restrictive for all to authenticated
  using (account_id = public.current_account_id());
create trigger set_account_id before insert on public.account_invites
  for each row execute function public.set_account_id_default();

create policy "invites: admin gestiona" on public.account_invites
  for all to authenticated
  using (account_id = public.current_account_id() and public.my_role() = 'admin')
  with check (account_id = public.current_account_id() and public.my_role() = 'admin');

-- 4. handle_new_user reescrito --------------------------------------------------
create or replace function public.handle_new_user()
 returns trigger
 language plpgsql security definer set search_path to ''
as $function$
declare
  v_invite public.account_invites%rowtype;
begin
  -- (a) cliente: enlaza su fila por email (el account ya vive en la fila clients)
  update public.clients set user_id = new.id
  where lower(email) = lower(new.email) and user_id is null;
  if found then
    return new;
  end if;

  -- (b) staff con invitación: perfil con el account y rol de la invitación
  select * into v_invite
  from public.account_invites
  where lower(email) = lower(new.email) and accepted_at is null
  order by created_at desc
  limit 1;

  if found then
    insert into public.profiles (id, full_name, role, account_id)
    values (
      new.id,
      coalesce(new.raw_user_meta_data ->> 'full_name', ''),
      v_invite.role,
      v_invite.account_id
    );
    update public.account_invites set accepted_at = now() where id = v_invite.id;
    return new;
  end if;

  -- (c) sin cliente ni invitación: perfil huérfano (account_id null) → la app lo bloquea
  --     hasta que se le asigne un account. NO se auto-asigna admin.
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), 'coach');
  return new;
end;
$function$;
