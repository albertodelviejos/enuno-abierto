-- Seguridad, fase 1 — docs/AUDITORIA-2026-12-13.md
--
-- APLICADA en el pool (dihrbbucnuicxexknacp) el 13-dic-2026 a las 16:05 UTC, a mano, con
-- la web de main aún desplegada. El nombre del fichero lleva la versión con la que quedó
-- registrada en supabase_migrations, para que `supabase db push` no la repita.
-- Va antes que la web que la acompaña: esa web llama a consume_ai_quota.
--
-- Qué cierra, por apartado del informe:
--   1. my_role() del negocio ACTIVO                      (§3 de septiembre)
--   2. accounts de solo lectura para los tenants          (N2)
--   3. role_tabs sin escritura desde la API               (N6)
--   4. Enlace de cliente / invitación solo con email verificado, y created_at no
--      manipulable desde la API                          (N4, N5)
--   5. Guardas que un rol o una ficha NULL se saltaban    (§2 de septiembre, N9, N15)
--   6. Cuota de llamadas a la IA                          (N8)
--   7. EXECUTE de las funciones SECURITY DEFINER          (N1, N3) — va al final para
--      cubrir también las funciones nuevas de esta migración.
--
-- App Flutter: no cambia la firma de ninguna RPC del contrato (AGENTS.md). Sí cambian
-- dos comportamientos, a propósito:
--   · claim_client() ya no enlaza una ficha a un usuario con contraseña ni a uno con el
--     email sin verificar. Los clientes entran por OTP, que no deja contraseña, así que
--     el flujo normal de la app no cambia.
--   · my_role() devuelve NULL al staff que tiene activo un negocio donde es cliente.
--
-- Comprobar después de aplicar (solo lectura):
--   select p.proname, has_function_privilege('anon', p.oid, 'execute')
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.prosecdef order by 2 desc, 1;
--   → anon solo en: account_by_host, appointment_public, available_slots,
--     branding_by_host, branding_for_account, landing_by_host.


-- 1. my_role() del negocio activo ----------------------------------------------------
-- Antes buscaba el perfil solo por auth.uid(). Con el modelo "staff de A + cliente de B",
-- al activar B el claim pasaba a B pero my_role() seguía diciendo 'admin': las policies
-- que combinan current_account_id() y my_role() le daban la gestión de B.
-- Un perfil huérfano (account_id null) pasa de 'coach' a NULL: no tiene negocio en el que
-- ser coach, y (app)/layout.tsx ya lo trata como "cuenta sin asignar".
create or replace function public.my_role()
returns public.app_role
language sql stable security definer set search_path = ''
as $$
  select role from public.profiles
   where id = auth.uid()
     and account_id = public.current_account_id()
$$;


-- 2. accounts: los tenants solo leen la suya -------------------------------------------
-- La policy FOR ALL dejaba al admin cambiar custom_domain (y quedarse el host de otro
-- negocio: account_by_host prioriza el dominio exacto), slug, plan, status, o borrar la
-- fila con todo el negocio en cascada. La web nunca escribe accounts; el alta va por
-- provision_account con service role.
drop policy if exists "accounts: admin gestiona la suya" on public.accounts;

-- Defensa extra: un dominio propio no puede ser un subdominio de la plataforma.
-- account_by_host prioriza el dominio exacto, así que "alejandro.enuno.app" como
-- custom_domain de otro negocio le quitaría el host a su dueño. El propio enuno.app sí
-- se permite: es el custom_domain de la cuenta de la plataforma ("EnUno"). Comprobado en
-- producción el 13-dic, antes de aplicar: ninguna fila lo incumple, así que se valida entera.
alter table public.accounts
  add constraint accounts_custom_domain_externo
  check (custom_domain is null or lower(custom_domain) not like '%.enuno.app');


-- 3. role_tabs: sin escritura desde la API ---------------------------------------------
-- Es una tabla GLOBAL (sin account_id): la policy dejaba al admin de cualquier negocio
-- cambiar el menú de todos, incluido un tab_key '/evil.tld/…' que sidebar-nav convierte
-- en un enlace externo. Las pestañas ya se cambian por migración.
drop policy if exists "role_tabs: admin gestiona" on public.role_tabs;


-- 4. Enlace de cuentas solo con email verificado ----------------------------------------
-- handle_new_user enlazaba la ficha de cliente (o aceptaba la invitación de staff) al
-- INSERTAR el usuario, sin mirar si el email estaba verificado: un signUp con el email de
-- un cliente que aún no tenía cuenta se quedaba con su ficha.
--
-- Reglas nuevas:
--   · Ficha de cliente: solo si el email está verificado y el usuario NO tiene contraseña.
--     Los clientes entran por OTP. Un usuario con contraseña creado con el email de otro
--     es justo el ataque (con "Confirm email" activo, la víctima lo verificaría después
--     por OTP y la contraseña del atacante seguiría valiendo).
--   · Invitación de staff: solo con el email verificado. El staff se crea con la API admin
--     y email_confirm (equipo/crear, provision-account.sh), así que se enlaza al crearse.
--   · Si al crearse no está verificado, se enlaza al verificarlo (trigger nuevo).

create or replace function public.link_client_for_user(
  p_uid uuid, p_email text, p_eligible boolean
) returns uuid
language plpgsql security definer set search_path to ''
as $function$
declare
  v_client uuid;
begin
  if not coalesce(p_eligible, false) or p_email is null then
    return null;
  end if;
  -- staff de un negocio, o ya enlazado: nada que hacer (y sin chocar con el UNIQUE de
  -- clients.user_id, que antes tumbaba claim_client con 23505)
  if exists (select 1 from public.profiles where id = p_uid and account_id is not null)
     or exists (select 1 from public.clients where user_id = p_uid) then
    return null;
  end if;

  -- una sola ficha, la más antigua (created_at ya no lo puede fijar la API: apartado 4b)
  select id into v_client
    from public.clients
   where lower(email) = lower(p_email)
     and user_id is null
     and archived_at is null
   order by created_at, id
   limit 1;
  if v_client is null then
    return null;
  end if;

  update public.clients set user_id = p_uid where id = v_client;
  delete from public.profiles where id = p_uid and account_id is null;
  return v_client;
end;
$function$;

create or replace function public.accept_invite_for_user(
  p_uid uuid, p_email text, p_full_name text, p_verified boolean
) returns boolean
language plpgsql security definer set search_path to ''
as $function$
declare
  v_invite public.account_invites%rowtype;
begin
  if not coalesce(p_verified, false) or p_email is null then
    return false;
  end if;
  if exists (select 1 from public.profiles where id = p_uid and account_id is not null) then
    return false;
  end if;

  select * into v_invite
    from public.account_invites
   where lower(email) = lower(p_email) and accepted_at is null
   order by created_at desc
   limit 1;
  if not found then
    return false;
  end if;

  -- si ya tenía perfil huérfano (se creó sin verificar), lo completa
  insert into public.profiles (id, full_name, role, account_id)
  values (p_uid, coalesce(p_full_name, ''), v_invite.role, v_invite.account_id)
  on conflict (id) do update
    set role = excluded.role,
        account_id = excluded.account_id,
        full_name = coalesce(nullif(public.profiles.full_name, ''), excluded.full_name);
  update public.account_invites set accepted_at = now() where id = v_invite.id;
  return true;
end;
$function$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path to ''
as $function$
declare
  v_verified boolean := new.email_confirmed_at is not null;
begin
  -- (a) cliente
  if public.link_client_for_user(
       new.id, new.email,
       v_verified and coalesce(new.encrypted_password, '') = '') is not null then
    return new;
  end if;

  -- (b) staff con invitación
  if public.accept_invite_for_user(
       new.id, new.email, new.raw_user_meta_data ->> 'full_name', v_verified) then
    return new;
  end if;

  -- (c) sin ficha ni invitación (o sin verificar todavía): perfil huérfano. La app lo
  --     bloquea hasta que tenga negocio. NO se auto-asigna admin.
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), 'coach')
  on conflict (id) do nothing;
  return new;
end;
$function$;

create or replace function public.handle_user_confirmed()
returns trigger
language plpgsql security definer set search_path to ''
as $function$
begin
  if public.link_client_for_user(
       new.id, new.email, coalesce(new.encrypted_password, '') = '') is null then
    perform public.accept_invite_for_user(
      new.id, new.email, new.raw_user_meta_data ->> 'full_name', true);
  end if;
  return new;
end;
$function$;

drop trigger if exists on_auth_user_confirmed on auth.users;
create trigger on_auth_user_confirmed
  after update of email_confirmed_at on auth.users
  for each row
  when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function public.handle_user_confirmed();

-- claim_client() (RPC de la app Flutter): misma firma, mismas reglas que arriba.
create or replace function public.claim_client()
returns uuid
language plpgsql security definer set search_path to ''
as $function$
declare
  u record;
begin
  if exists (
    select 1 from public.profiles pr
     where pr.id = auth.uid() and pr.account_id is not null
  ) then
    return public.my_client_id();
  end if;

  select email, email_confirmed_at, encrypted_password into u
    from auth.users where id = auth.uid();
  if found then
    perform public.link_client_for_user(
      auth.uid(), u.email,
      u.email_confirmed_at is not null and coalesce(u.encrypted_password, '') = '');
  end if;

  return public.my_client_id();
end;
$function$;

-- 4b. created_at lo pone el servidor --------------------------------------------------
-- El enlace elige la ficha más antigua y la invitación más reciente. Con created_at
-- escribible desde la API, el admin de otro negocio podía colarse en ese orden
-- (created_at = '2000-01-01') y quedarse con el cliente o la invitación de otro.
-- Service role y psql (imports, ETL) siguen pudiendo fijarlo: no llevan rol de API.
create or replace function public.keep_server_created_at()
returns trigger
language plpgsql set search_path to ''
as $function$
begin
  if coalesce(auth.jwt() ->> 'role', '') in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.created_at := now();
    else
      new.created_at := old.created_at;
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists keep_server_created_at on public.clients;
create trigger keep_server_created_at
  before insert or update of created_at on public.clients
  for each row execute function public.keep_server_created_at();

drop trigger if exists keep_server_created_at on public.account_invites;
create trigger keep_server_created_at
  before insert or update of created_at on public.account_invites
  for each row execute function public.keep_server_created_at();


-- 5. Guardas que un NULL se saltaba ----------------------------------------------------
-- En SQL, `NULL <> 'admin'` y `NOT (false OR NULL)` son NULL, y un IF con NULL no entra.
-- Un cliente (my_role() NULL) o un staff (my_client_id() NULL) pasaban estas guardas.
-- Cuerpos copiados LITERALMENTE de su última definición; solo cambian las líneas de la
-- guarda (y los filtros de account que se indican).
--   finance_summary, create_team_invoice, register_vacation, business_kpis: rol NULL.
--   create_invoice: rol NULL + la búsqueda idempotente ahora filtra por account (N P3).
--   cancel_group_session: rol NULL + los avisos solo a fichas del propio account.
--   book_group_session: staff reservando a un cliente que no gestiona, o de otro negocio.
--   leave_session_waitlist: mismo patrón; el DELETE filtra por account.
--   member_sales: no comprobaba rol; un cliente veía las ventas del staff.

create or replace function public.finance_summary(p_from date, p_to date)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when public.my_role() is distinct from 'admin' then null else jsonb_build_object(
    'months', (
      select coalesce(jsonb_agg(row order by row->>'month'), '[]'::jsonb) from (
        select jsonb_build_object(
          'month', to_char(m, 'YYYY-MM'),
          'income', coalesce((select sum(amount) from public.payments
            where status = 'pagado' and paid_at >= m and paid_at < m + interval '1 month'
              and account_id = public.current_account_id()), 0),
          'expenses', coalesce((select sum(amount) from public.expenses
            where date >= m and date < m + interval '1 month'
              and account_id = public.current_account_id()), 0)
            + coalesce((select sum(base + commission) from public.team_invoices
            where status = 'pagada' and make_date(year, month, 1) = m
              and account_id = public.current_account_id()), 0)
        ) as row
        from generate_series(date_trunc('month', p_from), date_trunc('month', p_to), '1 month') m
      ) t
    ),
    'by_category', (
      select coalesce(jsonb_object_agg(category, total), '{}'::jsonb) from (
        select category, sum(amount) as total from public.expenses
        where date between p_from and p_to
          and account_id = public.current_account_id() group by category
        union all
        select 'equipo', sum(base + commission) from public.team_invoices
        where status = 'pagada'
          and account_id = public.current_account_id()
          and make_date(year, month, 1) between date_trunc('month', p_from) and p_to
        having sum(base + commission) is not null
      ) c
    )
  ) end
$$;

create or replace function public.create_team_invoice(p_user uuid, p_year int, p_month int)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_terms record;
  v_profile record;
  v_sales numeric;
  v_id uuid;
begin
  if public.my_role() is distinct from 'admin' then
    raise exception 'No autorizado';
  end if;
  if not exists (
    select 1 from public.profiles
    where id = p_user and account_id = public.current_account_id()
  ) then
    raise exception 'No autorizado';
  end if;

  select id into v_id from public.team_invoices
  where user_id = p_user and year = p_year and month = p_month;
  if found then
    return v_id;
  end if;

  select * into v_terms from public.member_terms where user_id = p_user;
  if not found then
    raise exception 'Sin condiciones laborales definidas';
  end if;
  select * into v_profile from public.profiles where id = p_user;

  v_sales := public.member_sales(p_user, p_year, p_month);

  insert into public.team_invoices
    (user_id, year, month, base, sales_total, commission, irpf_pct, seller, buyer)
  values (
    p_user, p_year, p_month,
    v_terms.base_salary,
    v_sales,
    round(v_sales * v_terms.commission_pct / 100, 2),
    v_terms.irpf_pct,
    jsonb_build_object(
      'name', coalesce(nullif(v_terms.tax_name, ''), v_profile.full_name),
      'nif', v_terms.tax_id,
      'address', v_terms.tax_address
    ),
    coalesce((select data->'company' from public.landing_config
              where account_id = public.current_account_id()), '{}'::jsonb)
  ) returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.register_vacation(p_user uuid, p_start date, p_end date)
 returns integer language plpgsql security definer set search_path to ''
as $function$
declare
  v_moved int;
begin
  if public.my_role() is distinct from 'admin' then
    raise exception 'No autorizado';
  end if;
  if not exists (
    select 1 from public.profiles where id = p_user and account_id = public.current_account_id()
  ) then
    raise exception 'No autorizado';
  end if;
  insert into public.vacations (user_id, start_date, end_date)
  values (p_user, p_start, p_end);
  update public.client_sessions
  set date = date + 7
  where status = 'pendiente'
    and date >= p_start
    and client_id in (
      select id from public.clients
      where coach_id = p_user and status = 'activo'
        and account_id = public.current_account_id()
    );
  get diagnostics v_moved = row_count;
  return v_moved;
end;
$function$;

create or replace function public.create_invoice(p_payment uuid)
 returns uuid language plpgsql security definer set search_path to ''
as $function$
declare
  v_pay record;
  v_client record;
  v_invoice uuid;
  v_year int := extract(year from current_date)::int;
  v_seq int;
begin
  if public.my_role() is null or public.my_role() not in ('admin', 'comercial') then
    raise exception 'No autorizado';
  end if;

  select id into v_invoice from public.invoices
  where payment_id = p_payment and account_id = public.current_account_id();
  if found then
    return v_invoice;
  end if;

  select * into v_pay from public.payments
  where id = p_payment and status = 'pagado'
    and account_id = public.current_account_id();
  if not found then
    raise exception 'El pago no existe o no está pagado';
  end if;

  select * into v_client from public.clients
  where (id = v_pay.client_id
         or (v_pay.lead_id is not null and lead_id = v_pay.lead_id))
    and account_id = public.current_account_id()
  limit 1;
  if not found then
    raise exception 'Sin cliente asociado al pago';
  end if;

  select coalesce(max(seq), 0) + 1 into v_seq from public.invoices
  where year = v_year and account_id = public.current_account_id();

  insert into public.invoices (year, seq, payment_id, client_id, concept, total, seller, buyer)
  values (
    v_year, v_seq, p_payment, v_client.id,
    v_pay.program || ' — ' || v_pay.months || ' meses',
    v_pay.amount,
    coalesce((select data->'company' from public.landing_config
              where account_id = public.current_account_id()), '{}'::jsonb),
    jsonb_build_object(
      'name', coalesce(nullif(v_client.tax_name, ''), v_client.full_name),
      'nif', v_client.tax_id,
      'address', v_client.tax_address,
      'email', v_client.email
    )
  ) returning id into v_invoice;

  return v_invoice;
end;
$function$;

create or replace function public.cancel_group_session(p_session uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  s record;
begin
  select * into s from public.group_sessions
  where id = p_session and account_id = public.current_account_id();
  if s.id is null then
    raise exception 'Sesión no encontrada';
  end if;
  if not coalesce(s.coach_id = auth.uid(), false)
     and public.my_role() is distinct from 'admin' then
    raise exception 'No autorizado';
  end if;
  update public.group_sessions set canceled_at = now()
  where id = p_session and canceled_at is null;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'email', c.email, 'name', c.full_name)), '[]'::jsonb)
    from public.session_bookings b
    join public.clients c on c.id = b.client_id
    where b.session_id = p_session and b.status <> 'cancelada'
      and c.account_id = public.current_account_id()
  );
end;
$$;

CREATE OR REPLACE FUNCTION public.business_kpis(p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_fact numeric; v_fact_ventas numeric; v_gastos numeric; v_adq numeric;
  v_altas int; v_activos int;
  v_logradas int; v_perdidas int; v_pendientes int;
  v_ltv numeric; v_cac numeric;
begin
  if public.my_role() is distinct from 'admin' then
    return null;
  end if;

  select coalesce(sum(amount), 0) into v_fact from public.payments
  where status = 'pagado' and paid_at >= p_from and paid_at < p_to
    and account_id = public.current_account_id();

  select coalesce(sum(amount), 0), count(*) into v_fact_ventas, v_altas
  from public.payments
  where status = 'pagado' and kind = 'venta' and paid_at >= p_from and paid_at < p_to
    and account_id = public.current_account_id();

  select
    coalesce((select sum(amount) from public.expenses
      where date >= p_from::date and date < p_to::date
        and account_id = public.current_account_id()), 0)
    + coalesce((select sum(base + commission) from public.team_invoices
      where status = 'pagada'
        and account_id = public.current_account_id()
        and make_date(year, month, 1) >= date_trunc('month', p_from)::date
        and make_date(year, month, 1) < p_to::date), 0)
  into v_gastos;

  select
    coalesce((select sum(amount) from public.expenses
      where category = 'ads' and date >= p_from::date and date < p_to::date
        and account_id = public.current_account_id()), 0)
    + coalesce((select sum(base + commission) from public.team_invoices
      where status = 'pagada'
        and account_id = public.current_account_id()
        and make_date(year, month, 1) >= date_trunc('month', p_from)::date
        and make_date(year, month, 1) < p_to::date), 0)
  into v_adq;

  select count(*) into v_activos from public.clients
  where status = 'activo' and account_id = public.current_account_id()
    and archived_at is null;

  select count(*) into v_logradas from public.payments
  where status = 'pagado' and kind = 'renovacion' and paid_at >= p_from and paid_at < p_to
    and account_id = public.current_account_id();

  select count(*) into v_perdidas from public.clients
  where period_end >= p_from::date and period_end < p_to::date and period_end < current_date
    and account_id = public.current_account_id()
    and archived_at is null;

  select count(*) into v_pendientes from public.clients
  where period_end >= p_from::date and period_end < p_to::date and period_end >= current_date
    and account_id = public.current_account_id()
    and archived_at is null;

  select coalesce(avg(total), 0) into v_ltv from (
    select sum(p.amount) as total
    from public.payments p
    join public.clients pa on pa.id = p.client_id
      or (p.lead_id is not null and pa.lead_id = p.lead_id)
    where p.status = 'pagado'
      and p.account_id = public.current_account_id()
    group by pa.id
  ) t;

  v_cac := case when v_altas > 0 then round(v_adq / v_altas, 2) end;

  return jsonb_build_object(
    'facturacion', v_fact,
    'gastos', v_gastos,
    'beneficio', v_fact - v_gastos,
    'margen', case when v_fact > 0 then round((v_fact - v_gastos) / v_fact * 100, 1) end,
    'altas', v_altas,
    'ticket_medio', case when v_altas > 0 then round(v_fact_ventas / v_altas, 2) end,
    'cac', v_cac,
    'clientes_activos', v_activos,
    'renov_logradas', v_logradas,
    'renov_perdidas', v_perdidas,
    'renov_pendientes', v_pendientes,
    'tasa_renovacion', case when v_logradas + v_perdidas > 0
      then round(v_logradas::numeric / (v_logradas + v_perdidas) * 100, 1) end,
    'ltv', round(v_ltv, 2),
    'ltv_cac', case when v_cac > 0 and v_ltv > 0 then round(v_ltv / v_cac, 1) end,
    'por_coach', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'nombre', pr.full_name,
        'pendientes', (select count(*) from public.clients x
          where x.coach_id = pr.id and x.account_id = public.current_account_id()
            and x.period_end >= p_from::date
            and x.period_end < p_to::date and x.period_end >= current_date),
        'logradas', (select count(*) from public.payments py
          join public.clients x on x.id = py.client_id
          where x.coach_id = pr.id and py.account_id = public.current_account_id()
            and py.kind = 'renovacion' and py.status = 'pagado'
            and py.paid_at >= p_from and py.paid_at < p_to),
        'perdidas', (select count(*) from public.clients x
          where x.coach_id = pr.id and x.account_id = public.current_account_id()
            and x.period_end >= p_from::date
            and x.period_end < p_to::date and x.period_end < current_date)
      ) order by pr.full_name), '[]'::jsonb)
      from public.profiles pr
      where pr.role = 'coach' and pr.active
        and pr.account_id = public.current_account_id()
    )
  );
end;
$function$;

create or replace function public.book_group_session(p_session uuid, p_client uuid default null)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_client uuid := coalesce(p_client, public.my_client_id());
  v_self boolean := coalesce(p_client is null or p_client = public.my_client_id(), false);
  s record;
  v_count int;
begin
  if v_client is null then
    raise exception 'No autorizado';
  end if;
  if not v_self and not coalesce(public.can_manage_client(v_client), false) then
    raise exception 'No autorizado';
  end if;

  select * into s from public.group_sessions
  where id = p_session and account_id = public.current_account_id() for update;
  if s.id is null or s.canceled_at is not null or s.starts_at <= now() then
    raise exception 'Sesión no disponible';
  end if;

  if v_self then
    if not exists (
      select 1 from public.clients c
      where c.id = v_client and c.status = 'activo'
    ) then
      raise exception 'No autorizado';
    end if;
    if s.program_id is not null and not exists (
      select 1 from public.client_programs cp
      where cp.client_id = v_client
        and cp.program_id = s.program_id
        and cp.active
    ) then
      raise exception 'Sesión no disponible';
    end if;
  end if;

  if exists (
    select 1 from public.session_bookings b
    where b.session_id = p_session
      and b.client_id = v_client
      and b.status <> 'cancelada'
  ) then
    raise exception 'Ya hay una plaza reservada para esta sesión';
  end if;

  select count(*) into v_count from public.session_bookings
  where session_id = p_session and status <> 'cancelada';

  if v_count >= s.capacity then
    insert into public.session_waitlist (session_id, client_id)
    values (p_session, v_client)
    on conflict (session_id, client_id) do nothing;
    return 'lista_espera';
  end if;

  insert into public.session_bookings (session_id, client_id, pack_id)
  values (p_session, v_client, public.pick_client_pack(v_client, s.starts_at));
  delete from public.session_waitlist
  where session_id = p_session and client_id = v_client;
  return 'reservada';
end;
$$;

create or replace function public.leave_session_waitlist(p_session uuid, p_client uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_client uuid := coalesce(p_client, public.my_client_id());
begin
  if v_client is null then
    raise exception 'No autorizado';
  end if;
  if v_client is distinct from public.my_client_id()
     and not coalesce(public.can_manage_client(v_client), false) then
    raise exception 'No autorizado';
  end if;
  delete from public.session_waitlist
  where session_id = p_session and client_id = v_client
    and account_id = public.current_account_id();
end;
$$;

create or replace function public.member_sales(p_user uuid, p_year integer, p_month integer)
 returns numeric language sql stable security definer set search_path to ''
as $function$
  select coalesce(sum(p.amount), 0)
  from public.payments p
  where p.status = 'pagado'
    and p.account_id = public.current_account_id()
    -- solo el admin, o cada miembro lo suyo (en WHERE: un rol NULL no devuelve nada)
    and (public.my_role() = 'admin' or p_user = auth.uid())
    and p.paid_at >= make_date(p_year, p_month, 1)
    and p.paid_at < make_date(p_year, p_month, 1) + interval '1 month'
    and (
      exists (select 1 from public.appointments a
              where a.lead_id = p.lead_id and a.closer_id = p_user)
      or exists (select 1 from public.clients pa
                 where pa.id = p.client_id and pa.coach_id = p_user)
    )
$function$;



-- 6. Cuota de IA ---------------------------------------------------------------------
-- /api/ia y /api/ia/nutricion llamaban al modelo sin límite. La cuenta se lleva aquí y
-- no en la ruta para que valga igual desde cualquier cliente.
create table if not exists public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists ai_usage_user_created on public.ai_usage (user_id, created_at desc);
create index if not exists ai_usage_account_id_idx on public.ai_usage (account_id);

alter table public.ai_usage enable row level security;

-- Mismo patrón que el resto de tablas de tenant (lo exige el meta-test 00). Sin policies
-- permissive: solo la escribe consume_ai_quota(), que es security definer.
create policy tenant_isolation on public.ai_usage
  as restrictive for all to authenticated
  using (account_id = public.current_account_id());

create trigger set_account_id
  before insert on public.ai_usage
  for each row execute function public.set_account_id_default();

-- true = puede llamar (y queda anotado); false = cuota agotada o sin negocio.
-- Límites en ventana móvil de 24 h: staff 60, cliente 10.
create or replace function public.consume_ai_quota(p_kind text)
returns boolean
language plpgsql security definer set search_path to ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_account uuid := public.current_account_id();
  v_limit int;
  v_used int;
begin
  if v_uid is null or v_account is null then
    return false;
  end if;
  v_limit := case
    when public.my_role() is not null then 60
    when public.my_client_id() is not null then 10
    else 0
  end;

  -- dos peticiones a la vez no pueden pasar las dos con el último hueco
  perform pg_advisory_xact_lock(hashtextextended('ai_usage:' || v_uid::text, 0));

  select count(*) into v_used
    from public.ai_usage
   where user_id = v_uid and created_at > now() - interval '24 hours';
  if v_used >= v_limit then
    return false;
  end if;

  insert into public.ai_usage (account_id, user_id, kind)
  values (v_account, v_uid, left(coalesce(p_kind, ''), 40));
  return true;
end;
$function$;


-- 7. EXECUTE de las funciones SECURITY DEFINER ------------------------------------------
-- Postgres concede EXECUTE a PUBLIC al crear una función, y Supabase no lo retira. Por eso
-- `revoke … from anon, authenticated` no bastaba: anon (miembro de PUBLIC) seguía pudiendo
-- llamar a provision_account (crear un negocio y su invitación de admin),
-- evaluate_client_risk (semáforo de todos los negocios), profile_id_by_email, etc.
--
-- Se rehace el permiso de TODAS las security definer de public (salvo las de extensiones):
--   · el hook de auth no se toca (ya estaba bien: solo supabase_auth_admin);
--   · las de trigger no se llaman como RPC: sin EXECUTE para nadie (el trigger no lo usa);
--   · las internas: solo service_role;
--   · las públicas por diseño (landing, reserva y marca sin sesión): anon y authenticated;
--   · el resto: authenticated, como hasta ahora.
-- Los helpers que usan las policies (current_account_id, my_role, …) quedan para
-- authenticated: ninguna policy para anon los llama (las dos de anon son USING (true)).
do $$
declare
  f record;
  v_internas text[] := array[
    'provision_account', 'profile_id_by_email', 'evaluate_client_risk',
    'evaluate_achievements', 'active_account_for_user',
    'link_client_for_user', 'accept_invite_for_user'];
  v_publicas text[] := array[
    'account_by_host', 'landing_by_host', 'available_slots', 'appointment_public',
    'branding_by_host', 'branding_for_account'];
begin
  for f in
    select p.oid::regprocedure as sig, p.proname, p.prorettype
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prosecdef
       and p.proname <> 'custom_access_token_hook'
       and not exists (
         select 1 from pg_depend d
          where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.prorettype = 'trigger'::regtype then
      continue;
    elsif f.proname = any (v_internas) then
      execute format('grant execute on function %s to service_role', f.sig);
    elsif f.proname = any (v_publicas) then
      execute format('grant execute on function %s to anon, authenticated, service_role', f.sig);
    else
      execute format('grant execute on function %s to authenticated, service_role', f.sig);
    end if;
  end loop;
end;
$$;

-- Y que no vuelva a pasar con las funciones que se creen a partir de ahora.
alter default privileges for role postgres in schema public
  revoke execute on functions from public;
