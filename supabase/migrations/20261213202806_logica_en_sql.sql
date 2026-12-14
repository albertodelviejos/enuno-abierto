-- Lógica de negocio en SQL — fase 3 (estructura), A6 y A8 de docs/AUDITORIA-2026-12-13.md
--
-- Aplicada en producción el 13-dic-2026, 20:28 UTC. Va ANTES que la web que la usa: el panel, duplicar
-- y asignar planes de nutrición, asignar coach y el buscador de alimentos llaman a las
-- funciones de aquí. Con la web nueva y sin esta migración, el panel enseña un aviso en
-- vez de cifras y esas acciones fallan con error (no hacen nada a medias).
--
-- Qué añade:
--   1. goal_progress(): progreso de un objetivo, UNA definición — la del semáforo, que es
--      la que ve el negocio. progress_pct(client_goals) es ese mismo valor en % entero,
--      como campo calculado de PostgREST para la ficha. evaluate_client_risk() pasa a
--      llamar a goal_progress(); el resto del cuerpo es literal (mismos ejes, mismos
--      umbrales, mismo resultado, mismos permisos).
--   2. panel_kpis(): las cifras del panel (A8). Antes la página bajaba todos los check-ins,
--      objetivos y pagos y las calculaba en TypeScript; PostgREST corta a 1000 filas
--      (max_rows) sin avisar, así que con un negocio grande las cifras salían mal.
--   3. duplicate_meal_plan() y assign_coach(): escrituras de varias filas que el navegador
--      hacía una a una. Ahora es una llamada y una transacción: todo o nada.
--   4. search_foods() y food_categories(): buscar en foods sin bajar la tabla entera.
--
-- Todas son SECURITY INVOKER: la RLS de siempre decide qué filas ve y toca cada uno, igual
-- que cuando lo hacía la web. Ninguna recibe el negocio por parámetro.
--
-- App Flutter: no cambia ninguna tabla ni ninguna RPC del contrato (AGENTS.md). Solo se
-- añaden funciones; evaluate_client_risk() conserva firma, permisos y resultado.


-- 1. Progreso de un objetivo --------------------------------------------------------------
-- 0 a 1 hacia el objetivo, sirve para bajar (peso) y para subir (repeticiones). NULL si aún
-- no hay valor actual o si inicio y objetivo coinciden (no hay recorrido).
--
-- Había dos copias y no decían lo mismo: la del semáforo usaba este cociente tal cual; la
-- de la web (crm.ts goalProgress) lo redondeaba a % entero con aritmética de coma
-- flotante, y en los empates exactos (12,5 %, 57,5 %…) el error de coma flotante a veces
-- redondeaba hacia abajo. Queda la del semáforo, en numeric exacto; el % entero de la
-- ficha y del panel sale de aquí con round() (mitad hacia arriba).
create function public.goal_progress(
  p_start numeric,
  p_current numeric,
  p_target numeric)
returns numeric
language sql
immutable
set search_path to ''
as $$
  select case
    when p_start is null or p_current is null or p_target is null then null
    when p_target = p_start then null
    else greatest(0, least(1, (p_current - p_start) / (p_target - p_start)))
  end
$$;

-- El mismo progreso en % entero (0-100). Lleva la fila como único argumento para que
-- PostgREST lo sirva como columna calculada: client_goals?select=*,progress_pct
create function public.progress_pct(g public.client_goals)
returns integer
language sql
immutable
set search_path to ''
as $$
  select round(public.goal_progress(g.start_value, g.current_value, g.target_value) * 100)::integer
$$;


-- El semáforo usa la definición de arriba. Cuerpo copiado LITERALMENTE de
-- 20260803000100_semaforo_override.sql (su última definición); solo cambia el eje 2, que
-- en vez de repetir la fórmula llama a goal_progress(). Mismo resultado: los dos casos
-- NULL de antes (sin valor actual, inicio = objetivo) los devuelve goal_progress(), y el
-- recorte a [0, 1] también.
create or replace function public.evaluate_client_risk()
 RETURNS TABLE(client_id uuid, client_name text, coach_id uuid, level text, reasons text[])
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- un override caducado deja de mandar: se limpia antes de evaluar, para que esta
  -- misma pasada ya devuelva el color que toque por datos
  update public.clients
     set health_override = null,
         health_override_reason = '',
         health_override_by = null,
         health_override_at = null,
         health_override_until = null
   where health_override is not null
     and health_override_until is not null
     and health_override_until < current_date;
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
      -- progreso 0-1 del objetivo: public.goal_progress(), la misma que lee la ficha
      cross join lateral (
        select public.goal_progress(g.start_value, g.current_value, g.target_value) as v
      ) gp
      cross join lateral (
        select case
                 when gp.v is null then null
                 when t.transcurrido is null or t.transcurrido < 0.2 then null
                 else least(2, gp.v / t.transcurrido)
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
       set health_level = coalesce(c.health_override, f.lvl),
           health_detail = f.detail || jsonb_build_object('auto_level', f.lvl),
           commercial_flags = f.cf,
           risk_reasons = f.rs,
           at_risk = (coalesce(c.health_override, f.lvl) = 'rojo'),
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
$function$;


-- 2. Cifras del panel ---------------------------------------------------------------------
-- Devuelve exactamente lo que calculaba (app)/panel/page.tsx, sin bajar filas a la web:
--
--   global      KPIs de coaching sobre las fichas vivas (archived_at null) que ve quien
--               llama: el coach, las suyas; el admin, todas las de su negocio.
--   per_coach   (solo admin) una fila por perfil con rol coach, por nombre, y al final
--               «Sin coach asignado» si hay fichas vivas sin coach. Una ficha cuyo coach
--               no tiene rol coach cuenta en global pero en ninguna fila, como antes.
--   debtors     (solo admin) fichas activas cuyo pagado no cubre lo esperado, de más a
--               menos pendiente, cortadas a p_debtors_limit (NULL = sin corte).
--   debtors_total  cuántas son en total, sin el corte.
--
-- KPIs de un conjunto de fichas:
--   activos       fichas con status 'activo'.
--   renov_pct     check-ins de esas fichas con renewed informado: % de renewed = true.
--   sat_programa  media de rating de sus check-ins (los que lo tienen).
--   sat_coach     media de coach_rating, igual.
--   resultados    media del % entero (progress_pct) de los objetivos con progreso de las
--                 fichas ACTIVAS del conjunto.
--   Sin datos, null (la web pinta «—»). Los check-ins y objetivos no se acotan por fecha.
--
-- renov_pct y resultados se redondean en float8 con floor(x + 0.5), que es lo que hacía
-- Math.round sobre la división en coma flotante de JS. No es capricho: en numeric exacto
-- 23 renovaciones de 40 dan 57,5 → 58, y la web enseñaba 57. Las medias de satisfacción
-- se devuelven en float8 sin redondear; la web las presenta con un decimal.
--
-- Pendiente de una ficha (lo de paymentTracking en crm.ts, con los pagos de client_id):
--   programa vigente  plans.id = plan_id; si no existe, el primero con name = program.
--   esperado          agreed_price; si no, total de su modalidad (payment_option_id); si
--                     no, plazos × importe del plan cuando la ficha va en fraccionado y el
--                     plan lo tiene; si no, offer_price o price del plan; sin plan, nada.
--   pagado            suma de sus pagos 'pagado' con plan_id = programa vigente.
--   pendiente         esperado − pagado; entra en la lista si es > 0.
--   last_pending      el pago 'pendiente' más reciente de la ficha (cualquier programa).
-- Los pagos que cuelgan del lead (lead_id) no cuentan aquí, igual que antes en el panel;
-- la ficha del cliente sí los suma. Ver el informe de la migración.
create function public.panel_kpis(p_debtors_limit integer default 100)
returns jsonb
language sql
stable
set search_path to ''
as $$
  with
  es_admin as (
    select coalesce(public.my_role() = 'admin', false) as si
  ),
  -- fichas vivas visibles: la misma consulta que hacía la página
  cl as (
    select c.id, c.coach_id, c.status, c.full_name, c.program, c.plan_id,
           c.payment_mode, c.payment_option_id, c.agreed_price
      from public.clients c
     where c.archived_at is null
  ),
  ck as (
    select k.client_id,
           count(k.renewed) as renov_n,
           count(*) filter (where k.renewed) as renov_si,
           coalesce(sum(k.rating), 0) as rating_sum,
           count(k.rating) as rating_n,
           coalesce(sum(k.coach_rating), 0) as coach_sum,
           count(k.coach_rating) as coach_n
      from public.client_checkins k
      join cl on cl.id = k.client_id
     group by k.client_id
  ),
  gl as (
    select g.client_id,
           coalesce(sum(gp.pct), 0) as pct_sum,
           count(gp.pct) as pct_n
      from public.client_goals g
      join cl on cl.id = g.client_id and cl.status = 'activo'
     cross join lateral (select public.progress_pct(g) as pct) gp
     group by g.client_id
  ),
  pc as (
    select cl.id, cl.coach_id, cl.status = 'activo' as activo,
           coalesce(ck.renov_n, 0) as renov_n,
           coalesce(ck.renov_si, 0) as renov_si,
           coalesce(ck.rating_sum, 0) as rating_sum,
           coalesce(ck.rating_n, 0) as rating_n,
           coalesce(ck.coach_sum, 0) as coach_sum,
           coalesce(ck.coach_n, 0) as coach_n,
           coalesce(gl.pct_sum, 0) as pct_sum,
           coalesce(gl.pct_n, 0) as pct_n
      from cl
      left join ck on ck.client_id = cl.id
      left join gl on gl.client_id = cl.id
  ),
  scopes as (
    select 0 as ord, 'global'::text as kind, null::uuid as coach_id,
           null::text as name, null::text as sort_name
    union all
    select 1, 'coach', p.id, coalesce(nullif(p.full_name, ''), 'Coach'), p.full_name
      from public.profiles p
     where p.role = 'coach'
       and (select si from es_admin)
    union all
    select 2, 'sin_coach', null, 'Sin coach asignado', null
     where (select si from es_admin)
       and exists (select 1 from cl where cl.coach_id is null)
  ),
  agg as (
    select s.ord, s.kind, s.coach_id, s.name, s.sort_name,
           count(pc.id) filter (where pc.activo) as activos,
           coalesce(sum(pc.renov_n), 0) as renov_n,
           coalesce(sum(pc.renov_si), 0) as renov_si,
           coalesce(sum(pc.rating_sum), 0) as rating_sum,
           coalesce(sum(pc.rating_n), 0) as rating_n,
           coalesce(sum(pc.coach_sum), 0) as coach_sum,
           coalesce(sum(pc.coach_n), 0) as coach_n,
           coalesce(sum(pc.pct_sum), 0) as pct_sum,
           coalesce(sum(pc.pct_n), 0) as pct_n
      from scopes s
      left join pc
        on s.kind = 'global'
        or (s.kind = 'coach' and pc.coach_id = s.coach_id)
        or (s.kind = 'sin_coach' and pc.coach_id is null)
     group by s.ord, s.kind, s.coach_id, s.name, s.sort_name
  ),
  kpi as (
    select a.ord, a.kind, a.coach_id, a.name, a.sort_name,
           jsonb_build_object(
             'activos', a.activos,
             'renov_pct', case when a.renov_n > 0 then
               floor((a.renov_si::float8 / a.renov_n::float8) * 100::float8
                     + 0.5::float8)::integer end,
             'resultados', case when a.pct_n > 0 then
               floor(a.pct_sum::float8 / a.pct_n::float8 + 0.5::float8)::integer end,
             'sat_programa', case when a.rating_n > 0 then
               a.rating_sum::float8 / a.rating_n::float8 end,
             'sat_coach', case when a.coach_n > 0 then
               a.coach_sum::float8 / a.coach_n::float8 end
           ) as kpis
      from agg a
  ),
  -- pagos agregados una sola vez (no una subconsulta por ficha)
  paid as (
    select pay.client_id, pay.plan_id, sum(pay.amount) as amount
      from public.payments pay
     where pay.status = 'pagado'
       and pay.client_id is not null
       and pay.plan_id is not null
       and (select si from es_admin)
     group by pay.client_id, pay.plan_id
  ),
  pend as (
    select pay.client_id, max(pay.created_at) as last_pending
      from public.payments pay
     where pay.status = 'pendiente'
       and pay.client_id is not null
       and (select si from es_admin)
     group by pay.client_id
  ),
  deb as (
    select cl.id, cl.full_name,
           coalesce(cur.name, cl.program) as program,
           coalesce(
             cl.agreed_price,
             case
               when opt.id is not null then opt.total
               when cur.id is null then null
               when cl.payment_mode = 'fraccionado'
                    and coalesce(cur.installments, 0) <> 0
                    and coalesce(cur.installment_amount, 0) <> 0
                 then cur.installments * cur.installment_amount
               else coalesce(cur.offer_price, cur.price)
             end
           ) - coalesce(paid.amount, 0) as pending,
           pend.last_pending
      from cl
      left join public.plans cur
        on cur.id = coalesce(
             (select p1.id from public.plans p1 where p1.id = cl.plan_id),
             (select p2.id from public.plans p2
               where p2.name = cl.program
               order by p2.created_at, p2.id
               limit 1))
      left join public.plan_payment_options opt on opt.id = cl.payment_option_id
      left join paid on paid.client_id = cl.id and paid.plan_id = cur.id
      left join pend on pend.client_id = cl.id
     where cl.status = 'activo'
       and (select si from es_admin)
  )
  select jsonb_build_object(
    'global', (select k.kpis from kpi k where k.kind = 'global'),
    'per_coach', coalesce(
      (select jsonb_agg(
                jsonb_build_object('coach_id', k.coach_id, 'name', k.name) || k.kpis
                order by k.ord, k.sort_name, k.coach_id)
         from kpi k
        where k.kind <> 'global'),
      '[]'::jsonb),
    'debtors', coalesce(
      (select jsonb_agg(
                jsonb_build_object(
                  'id', d.id,
                  'name', d.full_name,
                  'program', d.program,
                  'pending', d.pending,
                  'last_pending', d.last_pending)
                order by d.pending desc, d.full_name, d.id)
         from (select deb.*
                 from deb
                where deb.pending > 0
                order by deb.pending desc, deb.full_name, deb.id
                -- LIMIT NULL = sin corte (greatest(NULL, 0) daría 0: ignora los NULL)
                limit case when p_debtors_limit is null then null
                           else greatest(p_debtors_limit, 0) end) d),
      '[]'::jsonb),
    'debtors_total', (select count(*) from deb where deb.pending > 0)
  )
$$;


-- 3. Escrituras de varias filas en una transacción ----------------------------------------

-- Copia profunda de un plan de nutrición: plan → días → comidas → alternativas. Es lo que
-- hacía deepCopyPlan() en meal-plans-list.tsx con una petición por fila: si una fallaba a
-- mitad, quedaba un plan a medio copiar (y el error de las alternativas ni se miraba).
-- Mismos campos que antes: el plan nuevo lleva p_client (NULL = plantilla), p_name o el
-- nombre del original, notas y objetivos de macros; active vuelve a su valor por defecto.
-- account_id lo estampa el trigger, y la RLS decide si quien llama puede leer el original
-- y escribir la copia (para el cliente p_client).
create function public.duplicate_meal_plan(
  p_plan uuid,
  p_name text default null,
  p_client uuid default null)
returns uuid
language plpgsql
set search_path to ''
as $$
declare
  v_src public.meal_plans%rowtype;
  v_new uuid;
  v_days jsonb;
  v_meals jsonb;
begin
  select * into v_src from public.meal_plans where id = p_plan;
  if not found then
    raise exception 'Plan no encontrado' using errcode = 'P0002';
  end if;

  insert into public.meal_plans
    (client_id, name, notes, target_kcal, target_protein_g, target_carbs_g, target_fat_g)
  values
    (p_client, coalesce(p_name, v_src.name), v_src.notes, v_src.target_kcal,
     v_src.target_protein_g, v_src.target_carbs_g, v_src.target_fat_g)
  returning id into v_new;

  -- id viejo → id nuevo. Cada nivel va en su propia sentencia: la RLS de un hijo sube
  -- hasta el plan por el padre, y el padre tiene que estar ya insertado y visible.
  select coalesce(jsonb_object_agg(d.id, gen_random_uuid()), '{}'::jsonb)
    into v_days
    from public.meal_plan_days d
   where d.plan_id = p_plan;

  insert into public.meal_plan_days (id, plan_id, day_index, name)
  select (v_days ->> d.id::text)::uuid, v_new, d.day_index, d.name
    from public.meal_plan_days d
   where d.plan_id = p_plan;

  select coalesce(jsonb_object_agg(m.id, gen_random_uuid()), '{}'::jsonb)
    into v_meals
    from public.meals m
    join public.meal_plan_days d on d.id = m.day_id
   where d.plan_id = p_plan;

  insert into public.meals (id, day_id, slot, position, recipe_id, free_text, notes)
  select (v_meals ->> m.id::text)::uuid, (v_days ->> m.day_id::text)::uuid,
         m.slot, m.position, m.recipe_id, m.free_text, m.notes
    from public.meals m
    join public.meal_plan_days d on d.id = m.day_id
   where d.plan_id = p_plan;

  insert into public.meal_alternatives (meal_id, recipe_id, note, position)
  select (v_meals ->> a.meal_id::text)::uuid, a.recipe_id, a.note, a.position
    from public.meal_alternatives a
    join public.meals m on m.id = a.meal_id
    join public.meal_plan_days d on d.id = m.day_id
   where d.plan_id = p_plan;

  return v_new;
end;
$$;

-- Asignar (o quitar, con p_coach NULL) el coach de una ficha y avisarle. Es lo que hacía
-- client-status-bar.tsx en dos peticiones: si el aviso fallaba, la ficha quedaba asignada
-- sin que el coach se enterase, y si la ficha no se podía tocar (RLS), el aviso salía igual.
-- Igual que antes: con coach, una ficha 'por_asignar' pasa a 'activo' (cualquier otro
-- estado se respeta); sin coach, el estado no cambia y no hay aviso. El estado de partida
-- es el de la base, no el que tenía la pantalla abierta.
create function public.assign_coach(p_client uuid, p_coach uuid)
returns void
language plpgsql
set search_path to ''
as $$
declare
  v_name text;
  v_account uuid;
begin
  update public.clients c
     set coach_id = p_coach,
         status = case
                    when p_coach is not null and c.status = 'por_asignar' then 'activo'
                    else c.status
                  end
   where c.id = p_client
  returning c.full_name, c.account_id into v_name, v_account;
  if not found then
    raise exception 'Cliente no encontrado' using errcode = 'P0002';
  end if;

  -- El coach tiene que ser del equipo del negocio de la ficha: si no, la ficha quedaría
  -- con un coach ajeno y el aviso le llegaría a alguien de otro negocio. Se comprueba
  -- después del update para que una ficha ajena siga dando 'Cliente no encontrado'; el
  -- raise deshace el update.
  if p_coach is not null and not exists (
    select 1 from public.profiles p
     where p.id = p_coach
       and p.account_id = v_account
       and p.role in ('admin', 'coach')
  ) then
    raise exception 'El coach no es del equipo de este negocio' using errcode = '42501';
  end if;

  if p_coach is not null then
    insert into public.notifications (user_id, title, body, link)
    values (p_coach, 'Nuevo cliente asignado', v_name, '/clientes/' || p_client::text);
  end if;
end;
$$;


-- 4. Alimentos sin bajar la tabla entera --------------------------------------------------
-- La biblioteca de nutrición filtraba en el navegador sobre `foods` entero, y PostgREST
-- corta a 1000 filas. Mismo criterio que el filtro de antes (el nombre contiene el texto,
-- sin distinguir mayúsculas), por nombre. La web pide la página con range() y el total
-- con count=exact. Texto vacío = todos.
create function public.search_foods(p_query text default '')
returns setof public.foods
language sql
stable
set search_path to ''
as $$
  select f.*
    from public.foods f
   where strpos(lower(f.name), lower(coalesce(p_query, ''))) > 0
   order by f.name, f.id
$$;

-- Categorías en uso (para el desplegable de alta), sin las vacías.
create function public.food_categories()
returns text[]
language sql
stable
set search_path to ''
as $$
  select coalesce(
    array_agg(distinct f.category order by f.category) filter (where f.category <> ''),
    '{}'::text[])
    from public.foods f
$$;


-- Permisos ------------------------------------------------------------------------------
-- Supabase da EXECUTE a anon por defecto en las funciones nuevas: ninguna de estas es
-- para usuarios sin sesión.
revoke execute on function public.goal_progress(numeric, numeric, numeric) from public, anon;
revoke execute on function public.progress_pct(public.client_goals) from public, anon;
revoke execute on function public.panel_kpis(integer) from public, anon;
revoke execute on function public.duplicate_meal_plan(uuid, text, uuid) from public, anon;
revoke execute on function public.assign_coach(uuid, uuid) from public, anon;
revoke execute on function public.search_foods(text) from public, anon;
revoke execute on function public.food_categories() from public, anon;

grant execute on function public.goal_progress(numeric, numeric, numeric) to authenticated, service_role;
grant execute on function public.progress_pct(public.client_goals) to authenticated, service_role;
grant execute on function public.panel_kpis(integer) to authenticated, service_role;
grant execute on function public.duplicate_meal_plan(uuid, text, uuid) to authenticated, service_role;
grant execute on function public.assign_coach(uuid, uuid) to authenticated, service_role;
grant execute on function public.search_foods(text) to authenticated, service_role;
grant execute on function public.food_categories() to authenticated, service_role;
