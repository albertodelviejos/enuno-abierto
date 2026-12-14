-- BI: métricas comerciales agregadas (vistas sobre datos transaccionales)

create function public.commercial_metrics(p_from timestamptz, p_to timestamptz)
returns jsonb
language sql stable set search_path = ''
as $$
select jsonb_build_object(
  'leads_nuevos', (
    select count(*) from public.leads
    where created_at >= p_from and created_at < p_to
  ),
  'leads_ia', (
    select count(*) from public.leads
    where created_at >= p_from and created_at < p_to and booked_by_ia
  ),
  'agendadas', (
    select count(*) from public.appointments
    where starts_at >= p_from and starts_at < p_to and status <> 'cancelada'
  ),
  'realizadas', (
    select count(*) from public.appointments
    where starts_at >= p_from and starts_at < p_to and status = 'realizada'
  ),
  'no_acude', (
    select count(*) from public.appointments
    where starts_at >= p_from and starts_at < p_to and status = 'no_acude'
  ),
  'ventas', (
    select count(*) from public.patients
    where created_at >= p_from and created_at < p_to and lead_id is not null
  ),
  'facturacion', (
    select coalesce(sum(amount_paid), 0) from public.patients
    where created_at >= p_from and created_at < p_to
  ),
  'por_closer', (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'nombre', t.full_name,
          'agendadas', t.agendadas,
          'realizadas', t.realizadas,
          'ventas', t.ventas
        )
        order by t.full_name
      ),
      '[]'::jsonb
    )
    from (
      select
        pr.full_name,
        count(a.id) filter (where a.status <> 'cancelada') as agendadas,
        count(a.id) filter (where a.status = 'realizada') as realizadas,
        count(pt.id) as ventas
      from public.profiles pr
      left join public.appointments a
        on a.closer_id = pr.id
        and a.starts_at >= p_from and a.starts_at < p_to
      left join public.patients pt
        on pt.lead_id = a.lead_id
        and pt.created_at >= p_from and pt.created_at < p_to
      where pr.role in ('admin', 'comercial')
      group by pr.full_name
    ) t
  )
);
$$;
