-- Fase 5 (RET-01): clasificación automática de clientes "en riesgo".
--
-- El cron diario /api/cron/riesgo llama a evaluate_client_risk(), que
-- recalcula para cada cliente activo las señales de abandono y deja el
-- resultado materializado en la fila (at_risk + risk_reasons legibles tal
-- cual en la UI). La función devuelve solo los clientes que ENTRAN en
-- riesgo en esta pasada, para que el cron notifique una única vez.

alter table public.clients
  add column at_risk boolean not null default false,
  add column risk_reasons text[] not null default '{}',
  add column risk_checked_at timestamptz;

create index clients_at_risk on public.clients (at_risk) where at_risk;

create function public.evaluate_client_risk()
returns table (client_id uuid, client_name text, coach_id uuid, reasons text[])
language plpgsql security definer set search_path = ''
as $$
begin
  -- un cliente no activo nunca está "en riesgo"
  update public.clients c
     set at_risk = false, risk_reasons = '{}', risk_checked_at = now()
   where c.status <> 'activo'
     and (c.at_risk or c.risk_reasons <> '{}');

  return query
  with senales as (
    select
      c.id,
      c.full_name,
      c.coach_id as coach,
      c.at_risk as was_at_risk,
      array_remove(array[
        -- cumplimiento de entrenos bajo (solo si tenía sesiones programadas)
        case
          when exists (
            select 1 from public.client_sessions s
            where s.client_id = c.id
              and s.date >= current_date - 30 and s.date < current_date
          ) and (
            select (count(*) filter (where s.status = 'completada'))::numeric
                     / count(*)
            from public.client_sessions s
            where s.client_id = c.id
              and s.date >= current_date - 30 and s.date < current_date
          ) < 0.3
          then 'Cumplimiento de entrenos bajo: menos del 30 % de las sesiones de los últimos 30 días'
        end,
        -- nutrición asignada pero sin registrar nada
        case
          when exists (
            select 1 from public.meal_plans mp
            where mp.client_id = c.id and mp.active
          ) and not exists (
            select 1 from public.meal_logs ml
            where ml.client_id = c.id and ml.date >= current_date - 14
          )
          then 'Plan de nutrición sin ningún registro en los últimos 14 días'
        end,
        -- seguimiento parado (con margen de 30 días para clientes nuevos)
        case
          when c.created_at < now() - interval '30 days'
           and not exists (
            select 1 from public.client_checkins k
            where k.client_id = c.id and k.date >= current_date - 30
          )
          then 'Sin check-in en los últimos 30 días'
        end,
        -- impago de suscripción (lo marca el webhook de Stripe)
        case
          when c.payment_failed_at is not null
          then 'Impago: el último cobro de la suscripción falló'
        end,
        -- fin de plan próximo sin renovación (con suscripción activa el
        -- siguiente plazo extiende el periodo solo, no es señal)
        case
          when c.period_end is not null
           and c.period_end <= current_date + 14
           and c.stripe_subscription_id is null
           and not exists (
            select 1 from public.payments p
            where p.client_id = c.id
              and p.kind = 'renovacion' and p.status = 'pendiente'
          )
          then case
            when c.period_end < current_date
              then 'Plan vencido sin renovación en marcha'
            else 'El plan termina en menos de 14 días y no hay renovación en marcha'
          end
        end
      ], null) as rs
    from public.clients c
    where c.status = 'activo'
  ),
  upd as (
    update public.clients c
       set at_risk = cardinality(s.rs) > 0,
           risk_reasons = s.rs,
           risk_checked_at = now()
      from senales s
     where c.id = s.id
     returning c.id, s.was_at_risk, c.at_risk as now_at_risk
  )
  select s.id, s.full_name, s.coach, s.rs
  from upd u
  join senales s on s.id = u.id
  where u.now_at_risk and not u.was_at_risk;
end;
$$;

-- solo el cron (service role) evalúa
revoke execute on function public.evaluate_client_risk() from anon, authenticated;
