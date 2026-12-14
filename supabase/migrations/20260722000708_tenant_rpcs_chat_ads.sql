-- Multi-tenant Fase 1 — RPCs tenant-aware (lote 4: chat + ads)
-- can_access_thread: la rama 'grupo + my_role() not null' dejaba a cualquier staff de
-- cualquier tenant entrar en un hilo de grupo ajeno → guard de account sobre el hilo
-- (cubre además todas las ramas). thread_member_names devolvía TODOS los profiles →
-- scope por account. ads_kpis agregaba cross-tenant.

create or replace function public.can_access_thread(p_thread uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.chat_threads t
    where t.id = p_thread
      and t.account_id = public.current_account_id()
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

create or replace function public.thread_member_names(p_thread uuid)
returns table (user_id uuid, name text)
language sql stable security definer set search_path = ''
as $$
  select x.user_id, x.name from (
    select p.id as user_id, p.full_name as name from public.profiles p
    where p.account_id = public.current_account_id()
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

create or replace function public.ads_kpis(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_spend numeric; v_leads int; v_ventas numeric;
begin
  if public.my_role() is null then return null; end if;
  select coalesce(sum(amount), 0) into v_spend from public.expenses
  where category = 'ads' and date >= p_from::date and date < p_to::date
    and account_id = public.current_account_id();
  select count(*) into v_leads from public.leads
  where created_at >= p_from and created_at < p_to
    and account_id = public.current_account_id();
  select coalesce(sum(amount), 0) into v_ventas from public.payments
  where status = 'pagado' and kind = 'venta' and paid_at >= p_from and paid_at < p_to
    and account_id = public.current_account_id();
  return jsonb_build_object(
    'spend', v_spend,
    'leads', v_leads,
    'coste_por_lead', case when v_leads > 0 and v_spend > 0 then round(v_spend / v_leads, 2) end,
    'roas', case when v_spend > 0 then round(v_ventas / v_spend, 2) end
  );
end;
$$;
