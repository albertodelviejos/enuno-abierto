-- Quién ve qué dentro de un negocio: decisiones del 14-dic-2026 sobre los pendientes de
-- docs/AUDITORIA-2026-12-13.md («El cliente lee campos internos de su ficha» y «Permisos
-- internos amplios»).
--
-- Aplicada en producción el 14-dic-2026, 10:52 UTC. Va ANTES que la web que la usa: la web
-- nueva lee y escribe client_internal, y si llega primero esa tabla no existe (la ficha y la
-- lista de clientes dan error). Aplicarla y mergear la PR seguidos; entre una cosa y otra la
-- web vieja sigue funcionando (ver 2), solo que enseña vacíos los campos que se han movido.
-- Al aplicarla: 160 fichas copiadas (137 con notas, anamnesis o color puesto a mano), la
-- misma huella md5 de esos campos antes en clients y después en client_internal, y 0 fichas
-- con algo interno en clients.
--
-- 1. client_internal: lo que el equipo escribe sobre el cliente sale de clients.
--    El cliente lee su fila de clients entera (la app Flutter lo hace con select('*') en
--    perfil_screen.dart:53), así que no se le pueden quitar columnas con permisos: la
--    consulta entera fallaría. Lo que sí se puede es que esas columnas no lleven nada.
--    Pasan a una tabla 1:1 que solo ve el equipo, con las mismas reglas que clients:
--      admin y comercial: todas las fichas del negocio (leer y editar);
--      coach: las suyas sin archivar (leer y editar);
--      cliente: nada.
--    Campos: notes, anamnesis (la valoración que redacta la IA tras la videollamada),
--    commercial_flags («Impago»…), at_risk, risk_reasons, risk_checked_at, y el semáforo
--    (health_level, health_detail y la corrección manual health_override*).
--    Las filas las crea la base (backfill aquí y un trigger en cada alta de cliente) y se
--    borran con el cliente: el equipo solo lee y actualiza.
--
-- 2. Las columnas siguen en clients (la regla de AGENTS.md: quitar no), pero vacías:
--    se copian a client_internal, se vacían, y un trigger desvía a client_internal
--    cualquier escritura que llegue a ellas. Así no dependen de que nadie se acuerde:
--      la web vieja, mientras llega la nueva (una nota guardada en ese rato no se pierde);
--      los scripts de importación (scripts/*.py) que escriban esos campos;
--      cualquier función o código futuro que los escriba por error.
--    Quitarlas del todo puede ir en otra migración cuando no las escriba nadie.
--
-- 3. evaluate_client_risk() lee y escribe el semáforo en client_internal. Misma firma,
--    permisos y resultado; el cuerpo es el de 20261213202806_logica_en_sql.sql con solo
--    eso cambiado (marcado -- NUEVO). Hace upsert: una ficha sin fila (solo pasa en
--    pruebas, que cargan datos sin triggers) se crea en la pasada.
--
-- 4. Facturas: solo admin y comercial, como los pagos. Antes «invoices: equipo lee» las
--    abría a cualquier rol del equipo, coaches incluidos, con el NIF y la dirección del
--    cliente (invoices.buyer). El cliente sigue viendo las suyas.
--
-- 5. ads_kpis(): solo admin, como los gastos (expenses), de los que sale la inversión. Antes
--    cualquier rol del equipo obtenía inversión, leads, coste por lead y ROAS. Al resto le
--    devuelve null; el cuadro de mandos (admin y comercial) ya oculta el bloque con null.
--
-- 6. Chat antiguo (chat_messages): los canales del equipo («general», «clínica»…) siguen
--    abiertos a todo el equipo; los canales de cliente («cliente:<id>») pasan a la regla de
--    los chats directos de hoy (can_manage_client: su coach o el admin), para leer y para
--    escribir. El cliente lee y escribe su canal como antes. Los chats nuevos
--    (chat_threads) ya seguían esa regla y no cambian.
--
-- App Flutter: no cambia ninguna columna, tipo ni RPC del contrato
-- (supabase/tests/09_contrato_movil_test.sql). Su perfil lee de clients id, full_name,
-- email, phone, tax_*, daily_reminder, program y period_end, que no se tocan; los campos
-- vaciados no los usa. chat_messages: solo cambian las policies del equipo.
--
-- Comprobar ANTES de aplicar (solo lectura):
--   select count(*) from public.clients;                                   → N (las filas que se copian)
--   select count(*) from public.clients where notes <> '' or anamnesis <> ''
--     or health_override is not null;                                     → M (lo que hay que conservar)
--
-- Comprobar DESPUÉS (solo lectura):
--   select count(*) from public.client_internal;                           → N
--   select count(*) from public.client_internal where notes <> '' or anamnesis <> ''
--     or health_override is not null;                                     → M
--   select count(*) from public.clients where notes <> '' or anamnesis <> ''
--     or health_level <> 'gris' or health_override is not null
--     or commercial_flags <> '{}' or risk_reasons <> '{}' or at_risk;     → 0
--   select has_table_privilege('anon', 'public.client_internal', 'select'); → false
--   select public.schema_version();                                        → la versión de esta


set local lock_timeout = '5s';


-- 1. client_internal ----------------------------------------------------------------------

create table public.client_internal (
  -- 1:1 con clients. DEFERRABLE: el trigger de alta (abajo) crea esta fila en el BEFORE
  -- INSERT de clients, cuando la fila del cliente aún no existe; se comprueba al final.
  client_id uuid primary key
    references public.clients (id) on delete cascade deferrable initially deferred,
  account_id uuid not null references public.accounts (id) on delete cascade,
  -- mismos tipos, nulos, valores por defecto y checks que tenían en clients
  notes text not null default '',
  anamnesis text not null default '',
  commercial_flags text[] not null default '{}',
  at_risk boolean not null default false,
  risk_reasons text[] not null default '{}',
  risk_checked_at timestamptz,
  health_level text not null default 'gris'
    check (health_level in ('azul', 'verde', 'ambar', 'rojo', 'blanco', 'gris')),
  health_detail jsonb not null default '{}',
  health_override text
    check (health_override in ('azul', 'verde', 'ambar', 'rojo', 'blanco')),
  health_override_reason text not null default '',
  health_override_by uuid references public.profiles (id) on delete set null,
  health_override_at timestamptz,
  health_override_until date,
  constraint client_internal_override_motivado
    check (health_override is null or length(trim(health_override_reason)) > 0)
);

create index client_internal_account_id_idx on public.client_internal (account_id);
create index client_internal_health_override_by_idx on public.client_internal (health_override_by);

alter table public.client_internal enable row level security;

create policy tenant_isolation on public.client_internal
  as restrictive for all to authenticated
  using (account_id = (select public.current_account_id()));

create trigger set_account_id
  before insert on public.client_internal
  for each row execute function public.set_account_id_default();

-- Las mismas reglas que clients para el equipo. Sin policy de cliente: no ve nada.
-- Sin INSERT ni DELETE: las filas las gestiona la base.
create policy "client_internal: admin y comercial leen" on public.client_internal
  for select to authenticated
  using ((select public.my_role()) in ('admin', 'comercial'));

create policy "client_internal: admin y comercial editan" on public.client_internal
  for update to authenticated
  using ((select public.my_role()) in ('admin', 'comercial'))
  with check ((select public.my_role()) in ('admin', 'comercial'));

-- La ficha del coach: suya y sin archivar, como «clients: coach ve los suyos». La
-- subconsulta pasa por la RLS de clients, que dice exactamente eso.
create policy "client_internal: coach ve los suyos" on public.client_internal
  for select to authenticated
  using (
    (select public.my_role()) is not null
    and exists (
      select 1 from public.clients c
       where c.id = client_internal.client_id
         and c.coach_id = (select auth.uid())
         and c.archived_at is null));

create policy "client_internal: coach edita los suyos" on public.client_internal
  for update to authenticated
  using (
    (select public.my_role()) is not null
    and exists (
      select 1 from public.clients c
       where c.id = client_internal.client_id
         and c.coach_id = (select auth.uid())
         and c.archived_at is null))
  with check (
    (select public.my_role()) is not null
    and exists (
      select 1 from public.clients c
       where c.id = client_internal.client_id
         and c.coach_id = (select auth.uid())
         and c.archived_at is null));

-- anon, nada. authenticated: leer y actualizar los campos, nunca a qué cliente o negocio
-- pertenece la fila (las policies ya lo acotan; esto evita moverla).
revoke all on public.client_internal from anon, authenticated;
grant select on public.client_internal to authenticated;
grant update (notes, anamnesis, commercial_flags, at_risk, risk_reasons, risk_checked_at,
              health_level, health_detail, health_override, health_override_reason,
              health_override_by, health_override_at, health_override_until)
  on public.client_internal to authenticated;
grant all on public.client_internal to service_role;


-- 2. Copiar, vaciar y desviar ---------------------------------------------------------------

insert into public.client_internal (
  client_id, account_id, notes, anamnesis, commercial_flags, at_risk, risk_reasons,
  risk_checked_at, health_level, health_detail, health_override, health_override_reason,
  health_override_by, health_override_at, health_override_until)
select id, account_id, notes, anamnesis, commercial_flags, at_risk, risk_reasons,
       risk_checked_at, health_level, health_detail, health_override, health_override_reason,
       health_override_by, health_override_at, health_override_until
  from public.clients;

-- Antes de crear el trigger: si no, este update lo dispararía y copiaría los vacíos.
update public.clients
   set notes = '', anamnesis = '', commercial_flags = '{}', at_risk = false,
       risk_reasons = '{}', risk_checked_at = null, health_level = 'gris',
       health_detail = '{}', health_override = null, health_override_reason = '',
       health_override_by = null, health_override_at = null, health_override_until = null
 where notes <> '' or anamnesis <> '' or commercial_flags <> '{}' or at_risk
    or risk_reasons <> '{}' or risk_checked_at is not null or health_level <> 'gris'
    or health_detail <> '{}' or health_override is not null
    or health_override_reason <> '' or health_override_by is not null
    or health_override_at is not null or health_override_until is not null;

-- En un alta crea la fila de client_internal con lo que traiga; en un cambio copia solo lo
-- que cambia (las columnas de clients están siempre vacías, así que «cambia» es «trae
-- algo»). Después deja vacías las de clients. SECURITY DEFINER: lo dispara quien ya pudo
-- escribir esa fila de clients (su RLS va antes), y client_internal no tiene policy de
-- INSERT.
create or replace function public.divert_client_internal_fields()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if tg_op = 'INSERT' then
    insert into public.client_internal (
      client_id, account_id, notes, anamnesis, commercial_flags, at_risk, risk_reasons,
      risk_checked_at, health_level, health_detail, health_override, health_override_reason,
      health_override_by, health_override_at, health_override_until)
    values (
      new.id, new.account_id, new.notes, new.anamnesis, new.commercial_flags, new.at_risk,
      new.risk_reasons, new.risk_checked_at, new.health_level, new.health_detail,
      new.health_override, new.health_override_reason, new.health_override_by,
      new.health_override_at, new.health_override_until)
    on conflict (client_id) do nothing;
  else
    update public.client_internal ci
       set notes = case when new.notes is distinct from old.notes
                        then new.notes else ci.notes end,
           anamnesis = case when new.anamnesis is distinct from old.anamnesis
                            then new.anamnesis else ci.anamnesis end,
           commercial_flags = case when new.commercial_flags is distinct from old.commercial_flags
                                   then new.commercial_flags else ci.commercial_flags end,
           at_risk = case when new.at_risk is distinct from old.at_risk
                          then new.at_risk else ci.at_risk end,
           risk_reasons = case when new.risk_reasons is distinct from old.risk_reasons
                               then new.risk_reasons else ci.risk_reasons end,
           risk_checked_at = case when new.risk_checked_at is distinct from old.risk_checked_at
                                  then new.risk_checked_at else ci.risk_checked_at end,
           health_level = case when new.health_level is distinct from old.health_level
                               then new.health_level else ci.health_level end,
           health_detail = case when new.health_detail is distinct from old.health_detail
                                then new.health_detail else ci.health_detail end,
           health_override = case when new.health_override is distinct from old.health_override
                                  then new.health_override else ci.health_override end,
           health_override_reason = case when new.health_override_reason is distinct from old.health_override_reason
                                         then new.health_override_reason else ci.health_override_reason end,
           health_override_by = case when new.health_override_by is distinct from old.health_override_by
                                     then new.health_override_by else ci.health_override_by end,
           health_override_at = case when new.health_override_at is distinct from old.health_override_at
                                     then new.health_override_at else ci.health_override_at end,
           health_override_until = case when new.health_override_until is distinct from old.health_override_until
                                        then new.health_override_until else ci.health_override_until end
     where ci.client_id = new.id;
  end if;

  new.notes := '';
  new.anamnesis := '';
  new.commercial_flags := '{}';
  new.at_risk := false;
  new.risk_reasons := '{}';
  new.risk_checked_at := null;
  new.health_level := 'gris';
  new.health_detail := '{}';
  new.health_override := null;
  new.health_override_reason := '';
  new.health_override_by := null;
  new.health_override_at := null;
  new.health_override_until := null;
  return new;
end;
$function$;

revoke all on function public.divert_client_internal_fields() from public, anon, authenticated;

-- El nombre importa: los triggers BEFORE de una tabla corren por orden alfabético, y este
-- tiene que ir después de set_account_id, que rellena new.account_id.
create trigger split_internal_fields
  before insert or update of notes, anamnesis, commercial_flags, at_risk, risk_reasons,
    risk_checked_at, health_level, health_detail, health_override, health_override_reason,
    health_override_by, health_override_at, health_override_until
  on public.clients
  for each row execute function public.divert_client_internal_fields();


-- 3. Semáforo en client_internal --------------------------------------------------------------

create or replace function public.evaluate_client_risk()
 RETURNS TABLE(client_id uuid, client_name text, coach_id uuid, level text, reasons text[])
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- un override caducado deja de mandar: se limpia antes de evaluar, para que esta
  -- misma pasada ya devuelva el color que toque por datos
  update public.client_internal                                       -- NUEVO: tabla
     set health_override = null,
         health_override_reason = '',
         health_override_by = null,
         health_override_at = null,
         health_override_until = null
   where health_override is not null
     and health_override_until is not null
     and health_override_until < current_date;
  -- un cliente no activo no tiene semáforo
  update public.client_internal ci                                    -- NUEVO: tabla
     set at_risk = false,
         risk_reasons = '{}',
         health_level = 'gris',
         health_detail = '{}',
         commercial_flags = '{}',
         risk_checked_at = now()
    from public.clients c                                             -- NUEVO
   where c.id = ci.client_id                                          -- NUEVO
     and c.status <> 'activo'
     and (ci.at_risk or ci.health_level <> 'gris'
          or ci.risk_reasons <> '{}' or ci.commercial_flags <> '{}');

  return query
  with base as (
    select c.id, c.full_name, c.coach_id as coach,
           c.account_id,                                              -- NUEVO
           coalesce(ci.health_level, 'gris') as was_level,            -- NUEVO: de client_internal
           c.created_at, c.period_start, c.period_end,
           c.payment_failed_at, c.stripe_subscription_id
      from public.clients c
      left join public.client_internal ci on ci.client_id = c.id      -- NUEVO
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
           b.account_id,                                              -- NUEVO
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

  -- NUEVO: upsert en client_internal en vez de update de clients. Con override, manda el
  -- override de la fila que ya existe; una fila nueva no tiene override.
  upd as (
    insert into public.client_internal as ci (
      client_id, account_id, health_level, health_detail, commercial_flags,
      risk_reasons, at_risk, risk_checked_at)
    select f.id, f.account_id, f.lvl,
           f.detail || jsonb_build_object('auto_level', f.lvl),
           f.cf, f.rs, f.lvl = 'rojo', now()
      from final f
    on conflict on constraint client_internal_pkey do update
       set health_level = coalesce(ci.health_override, excluded.health_level),
           health_detail = excluded.health_detail,
           commercial_flags = excluded.commercial_flags,
           risk_reasons = excluded.risk_reasons,
           at_risk = (coalesce(ci.health_override, excluded.health_level) = 'rojo'),
           risk_checked_at = excluded.risk_checked_at
    returning ci.client_id as id, ci.health_level as now_level
  )
  select f.id, f.full_name, f.coach, f.lvl, f.rs
    from upd u
    join final f on f.id = u.id
   where u.now_level = 'rojo' and f.was_level <> 'rojo';               -- NUEVO: was_level de final
end;
$function$;


-- 4. Facturas: admin y comercial --------------------------------------------------------------

drop policy "invoices: equipo lee" on public.invoices;
create policy "invoices: admin y comercial leen" on public.invoices
  for select to authenticated
  using ((select public.my_role()) in ('admin', 'comercial'));


-- 5. ads_kpis: solo admin ---------------------------------------------------------------------

create or replace function public.ads_kpis(p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_spend numeric; v_leads int; v_ventas numeric;
begin
  -- NUEVO: solo admin, como expenses (de donde sale la inversión). Antes: cualquier rol.
  if public.my_role() is distinct from 'admin' then return null; end if;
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
$function$;


-- 6. Chat antiguo: canales de cliente con la regla de los chats directos ---------------------
-- El id sale del nombre del canal solo si tiene forma de uuid; si no, null y
-- can_manage_client(null) es false (un canal «cliente:loquesea» no lo lee el equipo).

drop policy "chat: equipo lee" on public.chat_messages;
create policy "chat: equipo lee" on public.chat_messages
  for select to authenticated
  using (
    (select public.my_role()) is not null
    and (channel not like 'cliente:%'
         or public.can_manage_client(substring(channel from
              '^cliente:([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$')::uuid)));

drop policy "chat: cada uno escribe como él mismo" on public.chat_messages;
create policy "chat: cada uno escribe como él mismo" on public.chat_messages
  for insert to authenticated
  with check (
    (select public.my_role()) is not null
    and author_id = (select auth.uid())
    and (channel not like 'cliente:%'
         or public.can_manage_client(substring(channel from
              '^cliente:([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$')::uuid)));
