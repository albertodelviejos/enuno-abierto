-- Semáforo de salud del cliente: verde / ámbar / rojo / gris.
--
-- Sustituye al flag binario at_risk como criterio. Antes cualquier señal
-- encendía el rojo y el umbral de entrenos era del 30 %, así que casi nadie
-- llegaba a marcarse. Ahora se miden TRES EJES independientes y el color del
-- cliente es EL PEOR DE LOS TRES:
--
--   1. Adherencia   → ¿hace lo que se le ha mandado? (entrenos, datos, formularios)
--   2. Métricas     → ¿va bien en SUS objetivos, para el tiempo transcurrido?
--   3. Satisfacción → ¿qué nota puso en el formulario de satisfacción?
--
-- El gris es un estado de primera clase: un eje SIN DATOS no puede salir verde
-- (tranquiliza en falso) ni rojo (culpa al coach de algo que no ha pasado). Se
-- ignora al calcular el peor de los tres; si los tres son grises, el cliente es
-- gris.
--
-- Lo COMERCIAL sale del semáforo (impago, fin de plan sin renovación): un
-- cliente que entrena perfecto no debe ponerse rojo porque le falló la tarjeta.
-- Pasa a commercial_flags, que la ficha pinta en su propio bloque.
--
-- at_risk y risk_reasons se mantienen como derivados (at_risk = rojo) para no
-- romper el filtro del listado ni el índice parcial que ya existen.

alter table public.clients
  add column health_level text not null default 'gris'
    check (health_level in ('verde', 'ambar', 'rojo', 'gris')),
  add column health_detail jsonb not null default '{}',
  add column commercial_flags text[] not null default '{}';

create index clients_health_level on public.clients (health_level)
  where health_level in ('rojo', 'ambar');

-- ---------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------

-- score sin dato → gris. Umbrales inclusivos por arriba.
create function public.health_level_from(
  score numeric, umbral_verde numeric, umbral_ambar numeric
) returns text language sql immutable as $$
  select case
    when score is null then 'gris'
    when score >= umbral_verde then 'verde'
    when score >= umbral_ambar then 'ambar'
    else 'rojo'
  end;
$$;

-- el peor de los niveles, ignorando los grises
create function public.worst_health_level(levels text[])
returns text language sql immutable as $$
  select coalesce(
    (
      select l from unnest(levels) l
       where l in ('rojo', 'ambar', 'verde')
       order by case l when 'rojo' then 0 when 'ambar' then 1 else 2 end
       limit 1
    ),
    'gris'
  );
$$;

-- ---------------------------------------------------------------------------
-- evaluación
-- ---------------------------------------------------------------------------

-- cambia el returns table (añade level), así que hay que soltarla antes
drop function if exists public.evaluate_client_risk();

create function public.evaluate_client_risk()
returns table (
  client_id uuid, client_name text, coach_id uuid, level text, reasons text[]
)
language plpgsql security definer set search_path = ''
as $$
begin
  -- un cliente no activo no tiene semáforo
  update public.clients c
     set at_risk = false,
         risk_reasons = '{}',
         health_level = 'gris',
         health_detail = '{}',
         commercial_flags = '{}',
         risk_checked_at = now()
   where c.status <> 'activo'
     and (c.at_risk or c.health_level <> 'gris'
          or c.risk_reasons <> '{}' or c.commercial_flags <> '{}');

  return query
  with base as (
    select c.id, c.full_name, c.coach_id as coach,
           c.health_level as was_level,
           c.created_at, c.period_start, c.period_end,
           c.payment_failed_at, c.stripe_subscription_id
      from public.clients c
     where c.status = 'activo'
  ),

  -- --- eje 1a: entrenos completados sobre programados (28 días) -------------
  entrenos as (
    select b.id,
           count(*)::numeric as prog,
           (count(*) filter (where s.status = 'completada'))::numeric as hechas
      from base b
      join public.client_sessions s
        on s.client_id = b.id
       and s.date >= current_date - 28 and s.date < current_date
     group by b.id
  ),

  -- --- eje 1b: introducción de datos ----------------------------------------
  -- Solo body_stats y body_photo: son los únicos tipos de tarea cuya
  -- derivación por fecha exacta es fiable. nutrition y next_program quedan
  -- fuera a propósito (hoy no hay forma de completarlos).
  datos as (
    select b.id,
           count(*)::numeric as esperadas,
           (count(*) filter (where x.hecha))::numeric as hechas
      from base b
      join public.client_sessions s
        on s.client_id = b.id
       and s.date >= current_date - 28 and s.date < current_date
      cross join lateral jsonb_array_elements(s.tasks) t
      cross join lateral (
        select case t ->> 'kind'
                 when 'body_stats' then exists (
                   select 1 from public.client_metrics m
                    where m.client_id = b.id and m.date = s.date)
                 when 'body_photo' then exists (
                   select 1 from public.progress_photos p
                    where p.client_id = b.id and p.date = s.date)
               end as hecha
      ) x
     where t ->> 'kind' in ('body_stats', 'body_photo')
     group by b.id
  ),

  -- --- eje 1c: formularios --------------------------------------------------
  -- Se cuentan los pedidos con al menos 7 días de margen para responder.
  formularios as (
    select b.id,
           count(*)::numeric as pedidos,
           (count(*) filter (where fr.submitted_at is not null))::numeric as entregados
      from base b
      join public.form_requests fr
        on fr.client_id = b.id
       and fr.created_at < now() - interval '7 days'
       and fr.created_at >= now() - interval '28 days'
     group by b.id
  ),

  -- --- eje 1: media ponderada, renormalizada sobre lo que aplique -----------
  adh_partes as (
    select b.id,
           case when e.prog > 0 then e.hechas / e.prog end as r_entrenos,
           case when d.esperadas > 0 then d.hechas / d.esperadas end as r_datos,
           case when f.pedidos > 0 then f.entregados / f.pedidos end as r_forms
      from base b
      left join entrenos e on e.id = b.id
      left join datos d on d.id = b.id
      left join formularios f on f.id = b.id
  ),
  adherencia as (
    select p.id, p.r_entrenos, p.r_datos, p.r_forms,
           case when w.total > 0 then
             (coalesce(p.r_entrenos * 0.6, 0)
            + coalesce(p.r_datos * 0.2, 0)
            + coalesce(p.r_forms * 0.2, 0)) / w.total
           end as score
      from adh_partes p
      cross join lateral (
        select (case when p.r_entrenos is null then 0 else 0.6 end)
             + (case when p.r_datos is null then 0 else 0.2 end)
             + (case when p.r_forms is null then 0 else 0.2 end) as total
      ) w
  ),

  -- --- eje 2: objetivos contra el tiempo transcurrido -----------------------
  -- Un cliente con el 20 % del objetivo cuando lleva el 20 % del plan va BIEN.
  -- Por eso se compara progreso real / progreso esperado, no el progreso a
  -- secas. Antes del 20 % del plan no se juzga (ruido), y el ratio se capa a 2
  -- para que un objetivo desbocado no tape a los demás en la media.
  objetivos as (
    select b.id, avg(x.ratio) as score, count(x.ratio) as n
      from base b
      join public.client_goals g on g.client_id = b.id
      cross join lateral (
        select greatest(
                 coalesce(b.period_start, b.created_at::date),
                 g.created_at::date
               ) as inicio
      ) ini
      cross join lateral (
        select case
                 when b.period_end is null or b.period_end <= ini.inicio then null
                 else least(1, greatest(0,
                        (current_date - ini.inicio)::numeric
                        / (b.period_end - ini.inicio)::numeric))
               end as transcurrido
      ) t
      cross join lateral (
        select case
                 when g.current_value is null then null
                 when g.target_value = g.start_value then null
                 when t.transcurrido is null or t.transcurrido < 0.2 then null
                 else least(2,
                        greatest(0, least(1,
                          (g.current_value - g.start_value)
                          / (g.target_value - g.start_value)))
                        / t.transcurrido)
               end as ratio
      ) x
     group by b.id
  ),

  -- --- eje 3: satisfacción --------------------------------------------------
  -- La PEOR de las dos notas (programa y coach) del último check-in que traiga
  -- alguna. Más de 90 días sin nota vuelve a gris: un 9 de hace medio año no
  -- dice nada de hoy.
  satisfaccion as (
    select b.id, k.nota, k.fecha
      from base b
      left join lateral (
        select k.date as fecha,
               least(coalesce(k.rating, 99), coalesce(k.coach_rating, 99))::numeric as nota
          from public.client_checkins k
         where k.client_id = b.id
           and k.date >= current_date - 90
           and (k.rating is not null or k.coach_rating is not null)
         order by k.date desc
         limit 1
      ) k on true
  ),

  niveles as (
    select b.id, b.full_name, b.coach, b.was_level,
           b.payment_failed_at, b.period_end, b.stripe_subscription_id,
           a.score as adh, a.r_entrenos, a.r_datos, a.r_forms,
           o.score as met, o.n as n_objetivos,
           s.nota, s.fecha as nota_fecha,
           public.health_level_from(a.score, 0.8, 0.6) as lvl_adh,
           public.health_level_from(o.score, 0.8, 0.5) as lvl_met,
           public.health_level_from(s.nota, 8, 6) as lvl_sat
      from base b
      left join adherencia a on a.id = b.id
      left join objetivos o on o.id = b.id
      left join satisfaccion s on s.id = b.id
  ),

  final as (
    select n.*,
           public.worst_health_level(array[n.lvl_adh, n.lvl_met, n.lvl_sat]) as lvl,
           array_remove(array[
             case n.lvl_adh
               when 'rojo' then 'Adherencia baja: solo el ' || round(n.adh * 100)
                 || ' % de lo asignado en los últimos 28 días'
               when 'ambar' then 'Adherencia justa: el ' || round(n.adh * 100)
                 || ' % de lo asignado en los últimos 28 días'
             end,
             case n.lvl_met
               when 'rojo' then 'Objetivos muy por detrás de lo esperado para el tiempo de plan transcurrido'
               when 'ambar' then 'Objetivos por detrás de lo esperado para el tiempo de plan transcurrido'
             end,
             case n.lvl_sat
               when 'rojo' then 'Satisfacción baja: ' || n.nota || '/10 en el último check-in'
               when 'ambar' then 'Satisfacción mejorable: ' || n.nota || '/10 en el último check-in'
             end
           ], null) as rs,
           array_remove(array[
             case when n.payment_failed_at is not null
               then 'Impago: el último cobro de la suscripción falló' end,
             case
               when n.period_end is not null
                and n.period_end <= current_date + 14
                and n.stripe_subscription_id is null
                and not exists (
                  select 1 from public.payments p
                   where p.client_id = n.id
                     and p.kind = 'renovacion' and p.status = 'pendiente')
               then case
                 when n.period_end < current_date
                   then 'Plan vencido sin renovación en marcha'
                 else 'El plan termina en menos de 14 días y no hay renovación en marcha'
               end
             end
           ], null) as cf,
           jsonb_build_object(
             'adherencia', jsonb_build_object(
               'level', public.health_level_from(n.adh, 0.8, 0.6),
               'score', n.adh,
               'entrenos', n.r_entrenos,
               'datos', n.r_datos,
               'formularios', n.r_forms),
             'metricas', jsonb_build_object(
               'level', public.health_level_from(n.met, 0.8, 0.5),
               'score', n.met,
               'objetivos', n.n_objetivos),
             'satisfaccion', jsonb_build_object(
               'level', public.health_level_from(n.nota, 8, 6),
               'nota', n.nota,
               'fecha', n.nota_fecha)
           ) as detail
      from niveles n
  ),

  upd as (
    update public.clients c
       set health_level = f.lvl,
           health_detail = f.detail,
           commercial_flags = f.cf,
           risk_reasons = f.rs,
           at_risk = (f.lvl = 'rojo'),
           risk_checked_at = now()
      from final f
     where c.id = f.id
     returning c.id, f.was_level, c.health_level as now_level
  )
  select f.id, f.full_name, f.coach, f.lvl, f.rs
    from upd u
    join final f on f.id = u.id
   where u.now_level = 'rojo' and u.was_level <> 'rojo';
end;
$$;

-- solo el cron (service role) evalúa
revoke execute on function public.evaluate_client_risk() from anon, authenticated;
