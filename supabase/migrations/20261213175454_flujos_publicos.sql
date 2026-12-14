-- Flujos públicos (sin login) — docs/AUDITORIA-2026-09-08.md §6 y
-- docs/AUDITORIA-2026-12-13.md N12, N13
--
-- Aplicada en producción el 13-dic-2026, 17:54 UTC. Va ANTES que la web que la acompaña: esa web llama a submit_form_request,
-- complete_onboarding y check_booking_rate, y lee onboarding_links. Al revés no se rompe
-- nada: la migración solo añade, y la web vieja no usa nada de esto.
--
-- Qué añade:
--   1. onboarding_links — el contrato se firmaba en /onboarding/<clients.id>, el mismo id
--      que sale en las URLs del panel y en las notificaciones (N13). Ahora el enlace lleva
--      un token aleatorio, de un solo uso y con caducidad, como /f/<form_requests.id>.
--   2. complete_onboarding() — contrato, datos fiscales, cuestionario, aviso al equipo y
--      consumo del token en UNA transacción, con el account sacado del enlace (§6). Antes
--      el service role no sellaba account_id: se guardaba el contrato, fallaba el
--      cuestionario y el reintento chocaba con el contrato (409).
--   3. submit_form_request() — la respuesta pública de /f/ con el account de la petición
--      (§6: devolvía 500 en todo envío válido).
--   4. booking_attempts + check_booking_rate() — límite de la reserva pública por IP,
--      email y negocio (N12).
--
-- Las tres funciones son solo de service_role: las llaman las rutas públicas de la web,
-- que validan antes la entrada.
--
-- App Flutter: no cambia ninguna tabla ni RPC de las que usa; solo añade.
--
-- Comprobar después de aplicar (solo lectura):
--   select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon,
--          has_function_privilege('authenticated', p.oid, 'execute') as auth
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public'
--      and p.proname in ('complete_onboarding', 'submit_form_request', 'check_booking_rate');
--   → false / false en las tres.


-- 1. Enlaces de onboarding ---------------------------------------------------------------
-- El id de la fila es el token del enlace, como en form_requests: 122 bits aleatorios que
-- solo viajan en el enlace que el coach manda al cliente.
create table public.onboarding_links (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- 14 días: da margen al cliente sin dejar enlaces vivos para siempre en un chat
  expires_at timestamptz not null default now() + interval '14 days',
  used_at timestamptz
);

create index onboarding_links_client on public.onboarding_links (client_id);
create index onboarding_links_account_id_idx on public.onboarding_links (account_id);

alter table public.onboarding_links enable row level security;

create policy tenant_isolation on public.onboarding_links
  as restrictive for all to authenticated
  using (account_id = public.current_account_id());

create trigger set_account_id
  before insert on public.onboarding_links
  for each row execute function public.set_account_id_default();

-- El equipo crea, ve y anula los enlaces de sus clientes (como form_requests). Sin UPDATE:
-- used_at solo lo pone complete_onboarding(), y un enlace usado no se puede revivir.
create policy "onboarding_links: coach de su cliente lee" on public.onboarding_links
  for select to authenticated
  using (public.can_manage_client(client_id));

create policy "onboarding_links: coach de su cliente crea" on public.onboarding_links
  for insert to authenticated
  with check (
    public.can_manage_client(client_id)
    and used_at is null
    and expires_at <= now() + interval '30 days'
  );

create policy "onboarding_links: coach de su cliente anula" on public.onboarding_links
  for delete to authenticated
  using (public.can_manage_client(client_id));

-- La página pública lee con service role: anon no necesita nada.
revoke all on table public.onboarding_links from anon, authenticated;
grant select, insert, delete on table public.onboarding_links to authenticated;


-- 2. Completar el onboarding ---------------------------------------------------------------
-- Devuelve el resultado como texto para que la ruta lo traduzca a HTTP:
--   ok            contrato + datos fiscales + cuestionario guardados
--   answers_saved el contrato ya estaba firmado y faltaba el cuestionario (recuperación)
--   invalid_link  el token no existe (p. ej. un enlace viejo con el id del cliente)
--   expired       caducado
--   used          ya se usó
--   already_done  contrato firmado y nada pendiente
--   invalid       datos que no cuadran (formulario ajeno, firma o DNI vacíos)
--
-- p_form lo elige la ruta (el onboarding activo del negocio) para sanear las respuestas;
-- aquí se comprueba que de verdad sea el onboarding del negocio del cliente.
create or replace function public.complete_onboarding(
  p_token uuid,
  p_form uuid,
  p_answers jsonb,
  p_tax_name text,
  p_tax_id text,
  p_tax_address text,
  p_signature text
) returns text
language plpgsql security definer set search_path to ''
as $function$
declare
  v_link public.onboarding_links%rowtype;
  v_client record;
  v_signed boolean;
begin
  -- el enlace se bloquea: dos envíos a la vez con el mismo token no pasan los dos
  select * into v_link
    from public.onboarding_links
   where id = p_token
     for update;
  if not found then
    return 'invalid_link';
  end if;
  if v_link.used_at is not null then
    return 'used';
  end if;
  if v_link.expires_at <= now() then
    return 'expired';
  end if;

  select id, account_id, full_name, coach_id into v_client
    from public.clients
   where id = v_link.client_id;
  if not found or v_client.account_id is distinct from v_link.account_id then
    return 'invalid_link';
  end if;

  if p_answers is not null and jsonb_typeof(p_answers) <> 'object' then
    return 'invalid';
  end if;
  if p_form is not null and not exists (
    select 1 from public.forms
     where id = p_form
       and account_id = v_link.account_id
       and kind = 'onboarding'
  ) then
    return 'invalid';
  end if;

  -- contracts.client_id es la PK: si ya hay contrato, su fila queda bloqueada hasta el final
  perform 1 from public.contracts where client_id = v_client.id for update;
  v_signed := found;

  if v_signed then
    -- Recuperación: los contratos firmados mientras el cuestionario fallaba (§6) se
    -- quedaron sin respuestas. Se guardan ahora sin tocar contrato ni datos fiscales.
    if p_form is null or exists (
      select 1 from public.form_submissions
       where client_id = v_client.id and form_id = p_form
    ) then
      return 'already_done';
    end if;
  else
    if not starts_with(coalesce(p_signature, ''), 'data:image/png;base64,')
       or length(p_signature) > 300000
       or length(btrim(coalesce(p_tax_name, ''))) < 2
       or length(btrim(coalesce(p_tax_id, ''))) < 5 then
      return 'invalid';
    end if;

    begin
      insert into public.contracts (account_id, client_id, dni, signature, contract_text)
      values (
        v_link.account_id,
        v_client.id,
        btrim(p_tax_id),
        p_signature,
        coalesce((select data ->> 'contract' from public.landing_config
                   where account_id = v_link.account_id), ''));
    exception when unique_violation then
      -- otro enlace del mismo cliente firmó a la vez y ganó
      return 'already_done';
    end;

    update public.clients
       set tax_name = btrim(p_tax_name),
           tax_id = btrim(p_tax_id),
           tax_address = btrim(coalesce(p_tax_address, ''))
     where id = v_client.id;
  end if;

  if p_form is not null then
    insert into public.form_submissions (account_id, form_id, client_id, answers)
    values (v_link.account_id, p_form, v_client.id, coalesce(p_answers, '{}'::jsonb));
  end if;

  update public.onboarding_links set used_at = now() where id = v_link.id;

  -- Avisos: los admins de ESTE negocio y el coach del cliente. Antes la consulta cogía
  -- los admins de toda la plataforma.
  insert into public.notifications (account_id, user_id, title, body, link)
  select v_link.account_id, p.id, 'Onboarding completado', v_client.full_name,
         '/clientes/' || v_client.id
    from public.profiles p
   where p.account_id = v_link.account_id
     and (p.role = 'admin' or p.id = v_client.coach_id);

  return case when v_signed then 'answers_saved' else 'ok' end;
end;
$function$;


-- 3. Respuesta pública de un formulario (/f/<token>) --------------------------------------
--   ok | not_found | already_submitted | invalid
-- La ruta sanea las respuestas contra los campos del formulario antes de llamar.
create or replace function public.submit_form_request(p_request uuid, p_answers jsonb)
returns text
language plpgsql security definer set search_path to ''
as $function$
declare
  v_req public.form_requests%rowtype;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    return 'invalid';
  end if;

  -- bloqueada: un doble clic no deja dos respuestas
  select * into v_req
    from public.form_requests
   where id = p_request
     for update;
  if not found then
    return 'not_found';
  end if;
  if v_req.submitted_at is not null then
    return 'already_submitted';
  end if;

  -- formulario y ficha tienen que ser del negocio de la petición
  if not exists (select 1 from public.forms
                  where id = v_req.form_id and account_id = v_req.account_id)
     or not exists (select 1 from public.clients
                     where id = v_req.client_id and account_id = v_req.account_id) then
    return 'not_found';
  end if;

  insert into public.form_submissions (account_id, form_id, client_id, request_id, answers)
  values (v_req.account_id, v_req.form_id, v_req.client_id, v_req.id, p_answers);

  update public.form_requests set submitted_at = now() where id = v_req.id;
  return 'ok';
end;
$function$;


-- 4. Límite de la reserva pública -----------------------------------------------------------
-- Una fila por intento ADMITIDO. IP y email llegan ya como HMAC (la clave vive en la web):
-- aquí no se guarda ni la IP ni el email en claro.
create table public.booking_attempts (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.accounts (id) on delete cascade,
  kind text not null check (kind in ('book', 'slots')),
  ip_hash text not null,
  email_hash text,
  created_at timestamptz not null default now()
);

create index booking_attempts_account on public.booking_attempts (account_id, kind, created_at desc);
create index booking_attempts_ip on public.booking_attempts (ip_hash, created_at desc);
create index booking_attempts_email on public.booking_attempts (email_hash, created_at desc)
  where email_hash is not null;
create index booking_attempts_created on public.booking_attempts (created_at);

alter table public.booking_attempts enable row level security;

-- Mismo patrón que el resto de tablas de tenant (lo exige el meta-test 00). Sin policies
-- permissive: solo la escribe check_booking_rate(), que es security definer.
create policy tenant_isolation on public.booking_attempts
  as restrictive for all to authenticated
  using (account_id = public.current_account_id());

create trigger set_account_id
  before insert on public.booking_attempts
  for each row execute function public.set_account_id_default();

revoke all on table public.booking_attempts from anon, authenticated;

-- 'ok' = adelante (y queda anotado). Si no, el límite que salta: 'ip', 'email', 'account'.
-- 'invalid' si los argumentos no tienen sentido.
--
-- Límites (ventanas móviles):
--   book   misma IP en el mismo negocio  5 / hora y 20 / día
--          mismo email, en CUALQUIER negocio  4 / día  (invitaciones a una víctima)
--          el negocio entero  30 / hora y 150 / día  (ataque desde muchas IPs)
--   slots  misma IP en el mismo negocio  60 / hora (la web además cachea los huecos)
create or replace function public.check_booking_rate(
  p_account uuid,
  p_kind text,
  p_ip_hash text,
  p_email_hash text default null
) returns text
language plpgsql security definer set search_path to ''
as $function$
declare
  v_hour int;
  v_day int;
begin
  if p_account is null
     or p_kind is null or p_kind not in ('book', 'slots')
     or coalesce(p_ip_hash, '') = '' or length(p_ip_hash) > 128
     or length(coalesce(p_email_hash, '')) > 128 then
    return 'invalid';
  end if;

  if p_kind = 'slots' then
    -- dos peticiones a la vez no pasan las dos con el último hueco
    perform pg_advisory_xact_lock(
      hashtextextended('booking_attempts:slots:' || p_account::text || ':' || p_ip_hash, 0));

    select count(*) into v_hour
      from public.booking_attempts
     where account_id = p_account and kind = 'slots' and ip_hash = p_ip_hash
       and created_at > now() - interval '1 hour';
    if v_hour >= 60 then
      return 'ip';
    end if;
  else
    -- siempre en este orden (negocio y luego email): sin ciclos, sin interbloqueos
    perform pg_advisory_xact_lock(
      hashtextextended('booking_attempts:book:' || p_account::text, 0));
    if p_email_hash is not null then
      perform pg_advisory_xact_lock(
        hashtextextended('booking_attempts:email:' || p_email_hash, 0));
    end if;

    select count(*) filter (where created_at > now() - interval '1 hour'), count(*)
      into v_hour, v_day
      from public.booking_attempts
     where account_id = p_account and kind = 'book' and ip_hash = p_ip_hash
       and created_at > now() - interval '24 hours';
    if v_hour >= 5 or v_day >= 20 then
      return 'ip';
    end if;

    if p_email_hash is not null then
      select count(*) into v_day
        from public.booking_attempts
       where kind = 'book' and email_hash = p_email_hash
         and created_at > now() - interval '24 hours';
      if v_day >= 4 then
        return 'email';
      end if;
    end if;

    select count(*) filter (where created_at > now() - interval '1 hour'), count(*)
      into v_hour, v_day
      from public.booking_attempts
     where account_id = p_account and kind = 'book'
       and created_at > now() - interval '24 hours';
    if v_hour >= 30 or v_day >= 150 then
      return 'account';
    end if;
  end if;

  insert into public.booking_attempts (account_id, kind, ip_hash, email_hash)
  values (p_account, p_kind, p_ip_hash,
          case when p_kind = 'book' then p_email_hash end);

  -- limpieza de vez en cuando: más allá de un día no cuenta para ningún límite
  if random() < 0.02 then
    delete from public.booking_attempts where created_at < now() - interval '2 days';
  end if;

  return 'ok';
end;
$function$;


-- 5. EXECUTE: solo service_role -------------------------------------------------------------
-- Postgres concede EXECUTE a PUBLIC al crear la función (ver seguridad fase 1, apartado 7).
revoke all on function public.complete_onboarding(uuid, uuid, jsonb, text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.submit_form_request(uuid, jsonb)
  from public, anon, authenticated;
revoke all on function public.check_booking_rate(uuid, text, text, text)
  from public, anon, authenticated;

grant execute on function public.complete_onboarding(uuid, uuid, jsonb, text, text, text, text)
  to service_role;
grant execute on function public.submit_form_request(uuid, jsonb) to service_role;
grant execute on function public.check_booking_rate(uuid, text, text, text) to service_role;
