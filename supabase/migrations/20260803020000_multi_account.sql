-- Resolución de tenant robusta y determinista — soporte para la app nativa
--
-- CONTEXTO: en web el tenant lo fija el subdominio (Host). Una app móvil única no tiene
-- Host, así que el account sale del JWT y de las fichas del usuario. Eso destapa dos
-- problemas que el subdominio venía tapando.
--
-- PROBLEMA 1 (rompe el alta, y ya hay casos en producción): `clients.user_id` es UNIQUE
-- (20260705000012_app_cliente.sql:4). `handle_new_user` sellaba `user_id` en TODAS las
-- fichas que coincidían por email, sin `limit`. Con dos fichas del mismo email —basta un
-- duplicado dentro del MISMO negocio, o sea un simple error de datos— el update viola
-- `clients_user_id_key`. Y como el trigger es AFTER INSERT sobre auth.users, la violación
-- tumba el alta entera: esa persona NO PUEDE REGISTRARSE, con un error opaco. Ahora se
-- elige una sola ficha, de forma determinista.
--
-- PROBLEMA 2 (tenant no determinista): `my_client_id()` y el fallback de
-- `current_account_id()` no llevaban orden ni `limit`, así que con varias filas devolvían
-- una arbitraria, potencialmente distinta entre consultas.
--
-- MODELO: se mantiene el UNIQUE, o sea 1 usuario = 1 ficha de cliente. Lo que sí es
-- posible (y esta migración soporta) es ser staff de un negocio y cliente de otro, porque
-- son tablas distintas. El account activo se guarda como preferencia en
-- `auth.users.raw_user_meta_data.active_account_id`.
--
-- SEGURIDAD: esa preferencia la escribe el propio usuario (updateUser), así que NUNCA se
-- usa sin validar: `active_account_for_user()` solo la acepta si el usuario tiene de
-- verdad una fila en ese account. El hook la valida UNA vez al emitir el token y escribe
-- el claim ya comprobado, de modo que `current_account_id()` —que corre en cada policy
-- RLS— siga leyendo el claim sin pagar la validación en cada consulta.

-- 1. Resolución del account activo, validada y determinista ---------------------
create function public.active_account_for_user(p_uid uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  with mine as (
    -- prio 0 = staff: si alguien es staff de A y cliente de B, manda A
    select p.account_id, 0 as prio
      from public.profiles p
     where p.id = p_uid and p.account_id is not null
    union all
    select c.account_id, 1
      from public.clients c
     where c.user_id = p_uid and c.archived_at is null
  ),
  activas as (
    select m.account_id, min(m.prio) as prio
      from mine m
      join public.accounts a on a.id = m.account_id and a.status = 'active'
     group by m.account_id
  ),
  pref as (
    -- regex antes del cast: el usuario puede escribir basura en su propio metadata, y un
    -- cast fallido aquí reventaría la emisión del token, o sea el login entero
    select case
             when u.raw_user_meta_data ->> 'active_account_id'
                  ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             then (u.raw_user_meta_data ->> 'active_account_id')::uuid
           end as id
      from auth.users u
     where u.id = p_uid
  )
  select coalesce(
    (select a.account_id from activas a join pref p on p.id = a.account_id),  -- preferencia válida
    (select a.account_id from activas a order by a.prio, a.account_id limit 1) -- determinista
  )
$$;
revoke execute on function public.active_account_for_user(uuid) from anon, authenticated;

-- 2. current_account_id(): claim primero, y si no, la resolución de arriba -------
create or replace function public.current_account_id()
returns uuid
language sql stable security definer set search_path to ''
as $$
  select coalesce(
    nullif(auth.jwt() ->> 'account_id', '')::uuid,
    public.active_account_for_user(auth.uid())
  )
$$;

-- 3. El hook escribe el account YA validado en el claim --------------------------
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare
  v_uid     uuid := (event ->> 'user_id')::uuid;
  v_account uuid;
  claims    jsonb := event -> 'claims';
begin
  v_account := public.active_account_for_user(v_uid);

  if v_account is not null then
    claims := jsonb_set(claims, '{account_id}', to_jsonb(v_account::text));
    event  := jsonb_set(event, '{claims}', claims);
  end if;

  return event;
end;
$$;
grant execute on function public.custom_access_token_hook to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook from authenticated, anon, public;

-- 4. handle_new_user: no puede reventar el alta ---------------------------------
-- El cambio está en la rama (a): antes era un UPDATE ... WHERE email = ... sin limit, que
-- con dos fichas violaba el UNIQUE de user_id y dejaba a la persona sin poder registrarse.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path to ''
as $function$
declare
  v_invite public.account_invites%rowtype;
  v_client uuid;
begin
  -- (a) cliente: enlaza UNA sola ficha (la más antigua), nunca varias
  select id into v_client
    from public.clients
   where lower(email) = lower(new.email)
     and user_id is null
     and archived_at is null
   order by created_at, id
   limit 1;

  if v_client is not null then
    update public.clients set user_id = new.id where id = v_client;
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

-- 5. Los negocios del usuario, con su marca (para el selector de la app) ---------
-- Hoy será casi siempre uno solo; el caso con dos es staff de A + cliente de B.
-- Devuelve [] si no tiene ninguno. La app solo enseña selector si hay más de uno.
create function public.my_accounts()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with mine as (
    select p.account_id, 'staff'::text as role
      from public.profiles p
     where p.id = auth.uid() and p.account_id is not null
    union
    select c.account_id, 'client'::text
      from public.clients c
     where c.user_id = auth.uid() and c.archived_at is null
  )
  select coalesce(
    jsonb_agg(
      public.branding_for_account(m.account_id) || jsonb_build_object('role', m.role)
      order by public.branding_for_account(m.account_id) ->> 'name'
    ),
    '[]'::jsonb)
  from mine m
  where public.branding_for_account(m.account_id) is not null   -- descarta suspendidos
$$;
grant execute on function public.my_accounts() to authenticated;

-- 6. Cambiar de negocio activo ---------------------------------------------------
-- Valida la pertenencia ANTES de guardar. Tras llamarla, el cliente debe refrescar la
-- sesión (supabase.auth.refreshSession()) para que el hook reescriba el claim.
create function public.set_active_account(p_account uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles
     where id = auth.uid() and account_id = p_account
    union all
    select 1 from public.clients
     where user_id = auth.uid() and account_id = p_account and archived_at is null
  ) then
    raise exception 'No tienes acceso a ese negocio' using errcode = '42501';
  end if;

  update auth.users
     set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
                              || jsonb_build_object('active_account_id', p_account::text)
   where id = auth.uid();

  return public.branding_for_account(p_account);
end;
$$;
grant execute on function public.set_active_account(uuid) to authenticated;

-- 7. my_client_id(): la ficha del account ACTIVO, y determinista -----------------
create or replace function public.my_client_id()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select c.id
    from public.clients c
   where c.user_id = auth.uid()
     and c.archived_at is null
     and c.account_id = public.current_account_id()
   order by c.created_at, c.id
   limit 1
$$;

-- 8. claim_client(): una sola ficha, y que un perfil huérfano no lo bloquee ------
-- La guarda anterior era `not exists (profiles where id = auth.uid())` a secas. Como
-- handle_new_user crea un perfil huérfano (account_id null) a todo el que entra sin ficha
-- ni invitación, cualquiera que probase su email antes de que su coach le diera de alta
-- quedaba inhabilitado PARA SIEMPRE: su ficha posterior ya no se autoenlazaba nunca.
-- Irrelevante en web; constante en una app que cualquiera se descarga de la tienda.
-- Ahora solo bloquea el perfil de staff de verdad (con account), sella una sola ficha
-- (mismo motivo que en handle_new_user) y limpia el huérfano cuando el enganche funciona.
create or replace function public.claim_client()
returns uuid
language plpgsql security definer set search_path to ''
as $function$
declare
  v_client uuid;
begin
  if exists (
    select 1 from public.profiles pr
     where pr.id = auth.uid() and pr.account_id is not null
  ) then
    return public.my_client_id();
  end if;

  select id into v_client
    from public.clients
   where lower(email) = (select lower(u.email) from auth.users u where u.id = auth.uid())
     and user_id is null
     and archived_at is null
   order by created_at, id
   limit 1;

  if v_client is not null then
    update public.clients set user_id = auth.uid() where id = v_client;
    delete from public.profiles where id = auth.uid() and account_id is null;
  end if;

  return public.my_client_id();
end;
$function$;
