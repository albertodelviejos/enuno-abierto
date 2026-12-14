-- BI2: KPIs de negocio para el cuadro de mandos (solo admin)

create function public.business_kpis(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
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
  where status = 'pagado' and paid_at >= p_from and paid_at < p_to;

  select coalesce(sum(amount), 0), count(*) into v_fact_ventas, v_altas
  from public.payments
  where status = 'pagado' and kind = 'venta' and paid_at >= p_from and paid_at < p_to;

  select
    coalesce((select sum(amount) from public.expenses
      where date >= p_from::date and date < p_to::date), 0)
    + coalesce((select sum(base + commission) from public.team_invoices
      where status = 'pagada'
        and make_date(year, month, 1) >= date_trunc('month', p_from)::date
        and make_date(year, month, 1) < p_to::date), 0)
  into v_gastos;

  -- CAC: adquisición = ads + coste de equipo (nóminas + comisiones) del periodo
  select
    coalesce((select sum(amount) from public.expenses
      where category = 'ads' and date >= p_from::date and date < p_to::date), 0)
    + coalesce((select sum(base + commission) from public.team_invoices
      where status = 'pagada'
        and make_date(year, month, 1) >= date_trunc('month', p_from)::date
        and make_date(year, month, 1) < p_to::date), 0)
  into v_adq;

  select count(*) into v_activos from public.patients where status = 'activo';

  select count(*) into v_logradas from public.payments
  where status = 'pagado' and kind = 'renovacion' and paid_at >= p_from and paid_at < p_to;

  -- si renovó, su period_end se movió fuera de la ventana pasada;
  -- lo que queda vencido dentro de la ventana es churn
  select count(*) into v_perdidas from public.patients
  where period_end >= p_from::date and period_end < p_to::date and period_end < current_date;

  select count(*) into v_pendientes from public.patients
  where period_end >= p_from::date and period_end < p_to::date and period_end >= current_date;

  -- LTV histórico: media de lo pagado por cliente (ventas + renovaciones)
  select coalesce(avg(total), 0) into v_ltv from (
    select sum(p.amount) as total
    from public.payments p
    join public.patients pa on pa.id = p.patient_id
      or (p.lead_id is not null and pa.lead_id = p.lead_id)
    where p.status = 'pagado'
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
        'pendientes', (select count(*) from public.patients x
          where x.coach_id = pr.id and x.period_end >= p_from::date
            and x.period_end < p_to::date and x.period_end >= current_date),
        'logradas', (select count(*) from public.payments py
          join public.patients x on x.id = py.patient_id
          where x.coach_id = pr.id and py.kind = 'renovacion' and py.status = 'pagado'
            and py.paid_at >= p_from and py.paid_at < p_to),
        'perdidas', (select count(*) from public.patients x
          where x.coach_id = pr.id and x.period_end >= p_from::date
            and x.period_end < p_to::date and x.period_end < current_date)
      ) order by pr.full_name), '[]'::jsonb)
      from public.profiles pr where pr.role = 'coach' and pr.active
    )
  );
end;
$$;

revoke execute on function public.business_kpis(timestamptz, timestamptz) from anon;
