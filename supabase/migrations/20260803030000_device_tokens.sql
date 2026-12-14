-- Tokens de dispositivo para push NATIVO (FCM en Android, APNs vía FCM en iOS).
--
-- Por qué una tabla nueva y no reutilizar push_subscriptions: aquella guarda una
-- suscripción Web Push (endpoint + claves de cifrado p256dh/auth, RFC 8291), que es un
-- protocolo distinto. Un token de FCM es una sola cadena opaca y el envío lo hace Google.
-- Meterlos en la misma tabla obligaría a dejar columnas NOT NULL vacías y a distinguir el
-- tipo en cada consulta.
--
-- La PWA sigue usando push_subscriptions: durante un tiempo van a convivir la web y la
-- app, y un cliente puede tener las dos.

create table if not exists public.device_tokens (
  id uuid primary key default gen_random_uuid(),
  -- account_id + policy restrictive + trigger: el mismo patrón que el resto de tablas de
  -- tenant. No es opcional — el meta-test de 00_tenant_structure_test falla el build si
  -- una tabla nueva se queda fuera del aislamiento, que es justo para lo que existe.
  account_id uuid references public.accounts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Token de registro de FCM. Único: Google lo reemite y el mismo dispositivo no debe
  -- acabar con dos filas y recibir cada aviso por duplicado.
  token text not null unique,
  plataforma text not null check (plataforma in ('android', 'ios')),
  -- Para poder depurar "a este no le llegan" sin pedirle capturas.
  modelo text not null default '',
  version_app text not null default '',
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists device_tokens_user on public.device_tokens (user_id);
create index if not exists device_tokens_account_id_idx on public.device_tokens (account_id);

alter table public.device_tokens enable row level security;

-- Restrictive: se suma a las permissive de abajo en vez de sustituirlas, así que ninguna
-- fila de otra cuenta puede colarse por mucho que se añadan permisos después.
create policy tenant_isolation on public.device_tokens
  as restrictive to authenticated
  using (account_id = current_account_id());

create trigger set_account_id
  before insert on public.device_tokens
  for each row execute function set_account_id_default();

-- Cada usuario gestiona solo los suyos. El envío lo hace el servidor con service role,
-- que se salta la RLS.
create policy "device_tokens: los propios" on public.device_tokens
  for select to authenticated using (user_id = auth.uid());
create policy "device_tokens: alta de los propios" on public.device_tokens
  for insert to authenticated with check (user_id = auth.uid());
create policy "device_tokens: refrescar los propios" on public.device_tokens
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
create policy "device_tokens: baja de los propios" on public.device_tokens
  for delete to authenticated using (user_id = auth.uid());

comment on table public.device_tokens is
  'Tokens FCM de la app nativa. La PWA usa push_subscriptions (Web Push), que es otro protocolo.';

-- Registro o refresco desde la app, en una sola llamada.
--
-- Es un upsert por token y NO por (user_id, plataforma): un mismo usuario puede tener el
-- móvil y una tablet, y con la clave por usuario el segundo dispositivo pisaría al primero
-- y dejaría de recibir avisos sin que nadie se entere.
--
-- Además reasigna el token si cambió de dueño: en un móvil compartido, o al cerrar sesión
-- y entrar otra persona, FCM devuelve el MISMO token. Sin esta reasignación, los mensajes
-- del nuevo usuario le llegarían al anterior.
create or replace function public.register_device_token(
  p_token text,
  p_plataforma text,
  p_modelo text default '',
  p_version_app text default ''
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'no autenticado';
  end if;
  if coalesce(trim(p_token), '') = '' then
    return;
  end if;

  insert into public.device_tokens (user_id, token, plataforma, modelo, version_app)
  values (auth.uid(), trim(p_token), p_plataforma, coalesce(p_modelo, ''), coalesce(p_version_app, ''))
  on conflict (token) do update
    set user_id = auth.uid(),
        plataforma = excluded.plataforma,
        modelo = excluded.modelo,
        version_app = excluded.version_app,
        last_seen_at = now();
end;
$$;

revoke all on function public.register_device_token(text, text, text, text) from public;
grant execute on function public.register_device_token(text, text, text, text) to authenticated;

-- Al cerrar sesión la app llama aquí. Sin esto, quien cierra sesión sigue recibiendo los
-- avisos de su antigua cuenta hasta que FCM rote el token.
create or replace function public.unregister_device_token(p_token text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.device_tokens
   where token = trim(p_token) and user_id = auth.uid();
$$;

revoke all on function public.unregister_device_token(text) from public;
grant execute on function public.unregister_device_token(text) to authenticated;
