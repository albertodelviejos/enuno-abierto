-- REN: renovaciones — pagos ligados a cliente y métricas

alter table public.payments
  add column patient_id uuid references public.patients (id) on delete set null,
  add column kind text not null default 'venta'; -- venta | renovacion

create index payments_patient on public.payments (patient_id);

insert into public.message_templates (context, label, body) values
  ('renovacion', 'Enviar renovación', 'Hola {{lead.nombre}} 👋 Tu programa está a punto de terminar y no queremos que pierdas el ritmo. Aquí tienes tu enlace para renovar {{pago.programa}} ({{pago.meses}} meses): {{pago.link}} — Cualquier duda me dices 💪');

-- Facturación real: pagos de Stripe + altas manuales sin pago asociado (no doble conteo)
create or replace function public.commercial_metrics(p_from timestamptz, p_to timestamptz)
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
  'renovaciones', (
    select count(*) from public.payments
    where kind = 'renovacion' and status = 'pagado'
      and paid_at >= p_from and paid_at < p_to
  ),
  'facturacion', (
    (select coalesce(sum(amount), 0) from public.payments
     where status = 'pagado' and paid_at >= p_from and paid_at < p_to)
    +
    (select coalesce(sum(p.amount_paid), 0) from public.patients p
     where p.created_at >= p_from and p.created_at < p_to
       and p.amount_paid is not null
       and not exists (
         select 1 from public.payments pay
         where pay.status = 'pagado'
           and (pay.patient_id = p.id or pay.lead_id = p.lead_id)
       ))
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
