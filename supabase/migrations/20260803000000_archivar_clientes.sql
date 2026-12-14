-- Archivar clientes: la baja que no borra.
--
-- Hasta ahora no había forma de quitar a un cliente de en medio. El apaño era dejarlo en
-- 'finalizado', que solo lo esconde del listado de Clientes: sigue contando en los KPIs
-- del panel, sale en el selector de mensajes y en reuniones, y el cron le sigue mandando
-- recordatorios. Y un DELETE de verdad no es opción: 22 tablas cuelgan de clients con
-- on delete cascade (entrenos, sesiones, check-ins, objetivos, planes de comida, chat,
-- reservas, bonos, fotos, tareas, llamadas...) y payments/invoices se quedarían con
-- client_id a null, que es justo la columna por la que business_kpis y commercial_metrics
-- atribuyen la facturación. Borrar sale barato el día que se hace y caro todos los demás.
--
-- archived_at es la baja: el cliente y su histórico siguen enteros, pero desaparece de la
-- operativa diaria y pierde el acceso a la app. Restaurar lo devuelve todo.

alter table public.clients
  add column archived_at timestamptz,
  add column archived_by uuid references public.profiles (id) on delete set null;

-- A partir de aquí casi toda consulta de la app lleva "archived_at is null". El índice
-- parcial solo indexa a los vivos, que son los únicos que se listan.
create index clients_activos on public.clients (account_id) where archived_at is null;

-- my_client_id() es security definer, así que la RLS de clients no le aplica: sin filtrar
-- aquí, un cliente archivado seguiría entrando en /app como si nada. Cortarlo en la raíz
-- tumba de paso todo lo que cuelga de ella (planes de comida, objetivos, logros,
-- referidos, reservas), que es lo que se espera de una baja.
create or replace function public.my_client_id()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select id from public.clients where user_id = auth.uid() and archived_at is null
$$;

-- claim_client() engancha por email al usuario que entra por primera vez. Sin excluir
-- a los archivados, un ex-cliente que vuelve a entrar sellaría su user_id sobre la ficha
-- dada de baja. Entrar no entraría igualmente (devuelve my_client_id(), que ya filtra),
-- pero deja de escribir sobre un registro muerto — y si esa persona vuelve como cliente
-- nuevo, el enganche va a la ficha nueva y no se reparte entre las dos.
create or replace function public.claim_client()
returns uuid
language plpgsql security definer set search_path to ''
as $function$
begin
  update public.clients p set user_id = auth.uid()
  where lower(p.email) = (select lower(u.email) from auth.users u where u.id = auth.uid())
    and p.user_id is null
    and p.archived_at is null
    and not exists (select 1 from public.profiles pr where pr.id = auth.uid());
  return public.my_client_id();
end;
$function$;

-- Mismo problema, un escalón más arriba: handle_new_user engancha por email a CUALQUIER
-- ficha sin user_id y sale por la rama (a). Con un archivado por medio, alguien que
-- vuelve — contratado como staff, o dado de alta otra vez como cliente — se pegaría a la
-- ficha muerta, se saltaría su invitación y acabaría sin perfil, en la pantalla de "tu
-- cuenta no está asignada a ningún negocio". Ignorando a los archivados, la invitación
-- se procesa (rama b) o se crea la ficha nueva, que es lo que se espera.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path to ''
as $function$
declare
  v_invite public.account_invites%rowtype;
begin
  -- (a) cliente: enlaza su fila por email (el account ya vive en la fila clients)
  update public.clients set user_id = new.id
  where lower(email) = lower(new.email) and user_id is null and archived_at is null;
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

-- El equipo tampoco debería tropezárselos. El coach deja de verlos y de poder editarlos;
-- el admin los sigue viendo porque es quien archiva y quien tiene que poder restaurar
-- (su policy es for all sin condición y no se toca).
drop policy "clients: coach ve los suyos" on public.clients;
create policy "clients: coach ve los suyos" on public.clients
  for select to authenticated
  using (coach_id = auth.uid() and archived_at is null);

drop policy "clients: coach edita los suyos" on public.clients;
create policy "clients: coach edita los suyos" on public.clients
  for update to authenticated
  using (coach_id = auth.uid() and archived_at is null)
  with check (coach_id = auth.uid() and archived_at is null);

-- business_kpis mezcla dos cosas: dinero y plantilla. El dinero (facturacion, ticket
-- medio, LTV) sale de payments y de la unión payments↔clients, y NO se toca: un cliente
-- archivado pagó lo que pagó y tiene que seguir contando en la facturación y en el LTV
-- histórico. Lo que sí sobra es contarlo como plantilla viva — clientes_activos,
-- renov_perdidas y renov_pendientes son fotos del presente, y nadie va a renovar a quien
-- has dado de baja. Sin esto el panel se contradice: el recuento del RPC incluiría a los
-- archivados y el que calcula la propia página ya no.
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
  if public.my_role() <> 'admin' then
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
