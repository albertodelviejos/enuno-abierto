-- Endurecimiento, fase 4 — docs/AUDITORIA-2026-12-13.md (N16, sección P3 y A16)
--
-- Aplicada en producción el 13-dic-2026, 22:07 UTC, con las comprobaciones de abajo hechas
-- antes y después. Escrita sobre main (bd3896c). La prueba es
-- supabase/tests/12_endurecimiento_fase4_test.sql (y los asserts añadidos al 09), que solo
-- corren en CI (db-tests.yml).
--
-- Qué cierra, por apartado:
--   1. N16: assign_program solo copia programas (y sesiones de programa) del negocio activo,
--      y la policy de client_programs ya no acepta un program_id de otro negocio.
--   2. Baja de staff (P3): my_role() es NULL si profiles.active es false. Para que la baja
--      sirva de algo también la exigen can_manage_client() y las dos policies de clients
--      que miran coach_id = auth.uid(); sin eso, un coach dado de baja seguía viendo y
--      tocando a sus clientes por coach_id.
--   3. profiles (P3): permisos por columna. authenticated solo puede hacer UPDATE de
--      full_name y role, las dos columnas que la web actualiza con la sesión del usuario
--      (profile-form.tsx, team-table.tsx). Un admin ya no puede cambiar id ni account_id.
--   4. set_logs y meal_logs (P3): las policies de INSERT/UPDATE comprueban que la sesión o
--      la comida destino es del mismo cliente, no solo client_id.
--   5. available_slots (P3): days_ahead acotado a [0, 60]. La web pide 14 (slots) y 60 (book).
--   6. create_invoice (P3, 706:105): nada que hacer, ver el apartado.
--   7. register/unregister_device_token (P3): search_path vacío. device_tokens.account_id
--      pasa a NOT NULL.
--   8. search_path fijo en health_level_from, worst_health_level y set_landing_data_key
--      (aviso function_search_path_mutable del advisor).
--   9. account_by_host (P3): www.<dominio-propio> resuelve igual que <dominio-propio>, y el
--      dominio exacto gana de verdad al slug (antes perdía si el otro negocio no tenía
--      dominio propio: NULLS FIRST). landing_by_host pasa a usar account_by_host.
--  10. A16: índices que faltaban, y las policies que llaman a current_account_id() o a
--      my_role() pasan a (select …) (aviso auth_rls_initplan). Misma semántica.
--  11. Buckets (P3): lista blanca de MIME en fotos-progreso y adjuntos-chat.
--  12. Policies de reservas (P3, recursión 42P17): NO se tocan aquí; las arregla 20261213220743.
--
-- App Flutter (AGENTS.md): ninguna RPC del contrato cambia de firma. register_device_token
-- y unregister_device_token cambian el search_path; register además no guarda nada (y no
-- falla) si el usuario no tiene negocio. Las policies de set_logs y meal_logs siguen
-- dejando pasar lo que hace la app (upsert de series con su sesión, alta y baja de
-- comidas de su plan): lo comprueba el 09. Los buckets aceptan los cuatro tipos con los
-- que sube la app (subir_imagen.dart: jpeg, png, webp, heic).
--
-- Tipos de TS: device_tokens.account_id NOT NULL cambia src/lib/supabase/database.types.ts
-- (Row: string | null → string; Insert y Update: string | null → string). No se ha tocado:
-- el paso "tipos al día" de db-tests.yml fallará hasta regenerarlo. Ni la web ni la app
-- usan esos tipos.
--
-- Bloqueos: el apartado 10 hace ALTER POLICY en ~90 tablas (cada una pide ACCESS EXCLUSIVE
-- un instante) dentro de la misma transacción. Con lock_timeout, si alguna está ocupada la
-- migración entera falla y no aplica nada, en vez de dejar en cola a todas las consultas
-- que lleguen detrás. Mejor aplicarla en hora tranquila; si falla por el timeout, repetir.
--
-- ANTES de aplicar, en producción (solo lectura). Lo esperado va tras la flecha:
--   -- 1. programas cruzados (asignaciones y sesiones de programa de otro negocio)
--   select count(*) from public.client_programs cp join public.programs p on p.id = cp.program_id
--    where p.account_id <> cp.account_id;                                        → 0 (13-dic: 0)
--   select count(*) from public.program_sessions ps join public.programs p on p.id = ps.program_id
--    where p.account_id <> ps.account_id;                                        → 0
--   -- 2. bajas y coaches con fichas de otro negocio (perderían esas fichas)
--   select count(*) from public.profiles where not active;                      → 0 (13-dic: 0)
--   select count(*) from public.clients c join public.profiles p on p.id = c.coach_id
--    where p.account_id is distinct from c.account_id or not p.active;          → 0
--   -- 4. filas que ya apuntan a la sesión / comida de otro cliente (no se borran; solo
--   --    dejarían de poder editarse)
--   select count(*) from public.set_logs l join public.client_sessions s on s.id = l.session_id
--    where s.client_id <> l.client_id;                                          → 0
--   select count(*) from public.meal_logs l
--     join public.meals m on m.id = l.meal_id
--     join public.meal_plan_days d on d.id = m.day_id
--     join public.meal_plans mp on mp.id = d.plan_id
--    where mp.client_id is distinct from l.client_id;                          → 0
--   -- 7. tokens sin negocio (si hay alguno, el NOT NULL hace fallar la migración entera)
--   select count(*) from public.device_tokens where account_id is null;         → 0 (13-dic: 0)
--   -- 9. hosts cuyo resultado cambia: un slug igual al primer label de un dominio propio
--   --    ajeno, o un negocio con slug 'www'
--   select a.slug, b.custom_domain
--     from public.accounts a join public.accounts b on b.id <> a.id
--    where a.status = 'active' and b.status = 'active' and b.custom_domain is not null
--      and a.slug in (split_part(b.custom_domain, '.', 1), 'www');               → 0 filas
--   -- 10. índices que ya haya en esas tablas (si alguno ya cubre la columna, quitarlo de aquí)
--   select c.relname, i.relname, pg_get_indexdef(i.oid)
--     from pg_index x join pg_class i on i.oid = x.indexrelid join pg_class c on c.oid = x.indrelid
--    where c.relnamespace = 'public'::regnamespace
--      and c.relname in ('appointments', 'leads', 'form_submissions', 'form_requests', 'payments')
--    order by 1, 2;
--   -- 10. policies sin (select …): el bucle debería dejarlas en 0
--   select count(*) from pg_policies
--    where schemaname = 'public'
--      and regexp_replace(coalesce(qual, '') || ' ' || coalesce(with_check, ''),
--            '\( SELECT (public\.)?(current_account_id|my_role)\(\) AS \w+\)', '', 'g')
--          ~ '(current_account_id|my_role)\(\)';                                → 98 (13-dic)
--   -- 11. qué tipos hay ya subidos (lo que no esté en la lista nueva, deja de poder subirse)
--   select bucket_id, metadata ->> 'mimetype' as mime, count(*)
--     from storage.objects where bucket_id in ('fotos-progreso', 'adjuntos-chat')
--    group by 1, 2 order by 1, 3 desc;
--
-- DESPUÉS de aplicar (solo lectura):
--   select public.schema_version();                                     → '20261213220708'
--   la consulta de policies sin (select …) de arriba                     → 0
--     (si no, el aviso de la migración dice cuáles se quedaron y por qué)
--   select id, allowed_mime_types from storage.buckets
--    where id in ('fotos-progreso', 'adjuntos-chat');                   → las listas de abajo
--   select is_nullable from information_schema.columns
--    where table_name = 'device_tokens' and column_name = 'account_id'; → NO
--   select privilege_type, column_name from information_schema.column_privileges
--    where table_name = 'profiles' and grantee = 'authenticated' and privilege_type = 'UPDATE';
--                                                                        → full_name, role
--   Y a mano: subir una foto de progreso y un adjunto de chat desde la app y desde la web.

set local lock_timeout = '5s';


-- 1. N16: programas de otro negocio ---------------------------------------------------------
-- assign_program es security definer: salta la RLS, así que la policy de client_programs no
-- la frenaba. Leía el programa y sus sesiones solo por id: con el UUID de un programa de
-- otro negocio (un coach que trabajó allí lo tiene) se copiaba su biblioteca entera.
--
-- Cuerpo copiado de 20260730000000_harbiz_biblioteca.sql:180 (su última definición). Cambia:
--   · el programa se lee solo si es del negocio activo; si no, 'Programa no encontrado' (el
--     mismo mensaje si no existe, para no confirmar UUIDs de otros negocios). Antes, sin
--     programa, el insert fallaba por la FK (23503);
--   · las sesiones de programa también se filtran por negocio. La policy de program_sessions
--     no comprueba de quién es el program_id, así que otro negocio puede colgar sesiones
--     de un programa ajeno, y sin este filtro se copiaban.
create or replace function public.assign_program(p_client uuid, p_program uuid, p_start date)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_assign uuid; v_monday date; v_date date;
  v_rolling boolean; v_weeks int; r record;
begin
  if not public.can_manage_client(p_client) then
    raise exception 'No autorizado';
  end if;
  select rolling, weeks into v_rolling, v_weeks from public.programs
   where id = p_program and account_id = public.current_account_id();      -- NUEVO: negocio
  if not found then                                                         -- NUEVO
    raise exception 'Programa no encontrado';
  end if;
  insert into public.client_programs (client_id, program_id, start_date)
  values (p_client, p_program, p_start) returning id into v_assign;
  v_monday := p_start - (extract(isodow from p_start)::int - 1);
  if extract(isodow from p_start)::int > 5 then v_monday := v_monday + 7; end if;
  if v_rolling and v_weeks > 0 then
    v_monday := v_monday - (((extract(week from v_monday)::int - 1) % v_weeks)) * 7;
  end if;
  for r in select * from public.program_sessions
            where program_id = p_program
              and account_id = public.current_account_id()                 -- NUEVO: negocio
            order by week, weekday
  loop
    v_date := v_monday + (r.week - 1) * 7 + (r.weekday - 1);
    if v_date >= p_start then
      insert into public.client_sessions (client_id, assignment_id, date, title, blocks, tasks)
      values (p_client, v_assign, v_date, r.title, r.blocks, r.tasks);
    end if;
  end loop;
  return v_assign;
end;
$function$;

-- La escritura directa (insert/update por PostgREST) también: el programa tiene que ser del
-- negocio activo. Solo cambia el WITH CHECK; el USING sigue siendo can_manage_client.
-- (Dentro del exists ya manda la RLS de programs, que también es por negocio; el filtro
-- explícito es para no depender de eso.)
alter policy "client_programs: coach de su cliente" on public.client_programs
  with check (
    public.can_manage_client(client_id)
    and exists (
      select 1 from public.programs p
       where p.id = client_programs.program_id
         and p.account_id = (select public.current_account_id())
    )
  );


-- 2. Baja de staff ----------------------------------------------------------------------------
-- profiles.active existía pero nadie lo miraba. Con esto, poner active = false deja al
-- usuario sin rol en el negocio: todas las policies y RPC que piden my_role() le dicen que
-- no, y (app)/layout.tsx le enseña «tu cuenta no está asignada» (ya no ve su perfil).
-- Se deshace con active = true.
--
-- Cuerpo copiado de 20261213160503_seguridad_fase_1.sql:40. Solo añade «and active».
create or replace function public.my_role()
returns public.app_role
language sql stable security definer set search_path = ''
as $$
  select role from public.profiles
   where id = auth.uid()
     and account_id = public.current_account_id()
     and active                                                              -- NUEVO
$$;

-- can_manage_client da acceso por coach_id = auth.uid() sin mirar el rol. Es la puerta de
-- casi todo lo del cliente (sesiones, series, comidas, chat, fotos, bonos…), así que un
-- coach dado de baja seguía dentro. Ahora esa rama exige además un rol en el negocio.
-- No cambia nada para un coach activo: si es coach_id de una ficha de este negocio, su
-- perfil es de este negocio y my_role() no es NULL (comprobación previa del apartado 2).
--
-- Cuerpo copiado de 20260722000704_tenant_authz_helpers.sql:9. Solo cambia la rama coach_id.
create or replace function public.can_manage_client(p_patient uuid)
 returns boolean
 language sql stable security definer set search_path to ''
as $function$
  select exists (
    select 1 from public.clients p
    where p.id = p_patient
      and p.account_id = public.current_account_id()
      and ((p.coach_id = auth.uid() and public.my_role() is not null)        -- NUEVO: rol
           or public.my_role() = 'admin')
  );
$function$;

-- Las dos policies de clients que miran coach_id directamente (20260803000000:104-112),
-- con la misma condición añadida. clients es tabla del contrato Flutter, pero esto solo
-- toca el camino del coach: el cliente ve su ficha por «clients: cliente ve su ficha».
alter policy "clients: coach ve los suyos" on public.clients
  using (coach_id = auth.uid() and archived_at is null
         and (select public.my_role()) is not null);

alter policy "clients: coach edita los suyos" on public.clients
  using (coach_id = auth.uid() and archived_at is null
         and (select public.my_role()) is not null)
  with check (coach_id = auth.uid() and archived_at is null
              and (select public.my_role()) is not null);

-- Siguen mirando coach_id sin rol (no se tocan aquí; ver el informe): group_sessions
-- «responsable o admin edita/borra» (en la práctica cerradas: sin rol no se lee la fila),
-- session_bookings / session_waitlist (rotas por el apartado 12) y las RPC
-- cancel_group_booking y cancel_group_session.


-- 3. profiles: id y account_id fuera del alcance de la API -------------------------------------
-- «profiles: admin edita todos» tiene WITH CHECK (true): un admin podía reescribir el id de
-- un perfil de su negocio al de otro usuario (un cliente, que no tiene perfil) y hacerle
-- staff con el rol que quisiera. account_id ya lo frenaba tenant_isolation, pero mejor que
-- no se pueda ni intentar.
--
-- Permisos por columna y no un WITH CHECK más duro: un WITH CHECK solo ve la fila nueva, no
-- puede saber si id ha cambiado. Con esto Postgres lo rechaza antes de mirar ninguna policy
-- (42501), venga de la policy que venga.
--
-- Columnas: las que la web actualiza con la sesión del usuario — full_name
-- (profile-form.tsx) y role (team-table.tsx). equipo/crear y ops/access escriben con
-- service role, que no se toca. Ojo: una columna nueva de profiles NO será editable por
-- authenticated hasta que se le dé su grant; y active tampoco lo es: hoy la baja se hace
-- con service role o desde el SQL editor.
revoke update on public.profiles from anon, authenticated;
grant update (full_name, role) on public.profiles to authenticated;


-- 4. set_logs y meal_logs: la sesión / comida destino es del mismo cliente ---------------------
-- La de INSERT del cliente ya lo comprobaba; la de UPDATE no, así que el cliente podía
-- mover una serie suya a la sesión de otro cliente (y bloquearle el upsert de esa serie por
-- el unique de set_logs). La del coach (FOR ALL) no lo comprobaba en ningún caso, y la FK
-- salta la RLS: podía apuntar a sesiones de cualquier negocio.
--
-- Se cambia solo el WITH CHECK; el USING de cada una queda igual. El nuevo WITH CHECK del
-- cliente es literalmente el de su policy de INSERT.

-- set_logs: cliente (20260716000102_set_logs.sql:46). El upsert de la app (wod_repo.dart:195)
-- reescribe la serie en la misma sesión, así que pasa.
alter policy "set_logs: cliente corrige las suyas" on public.set_logs
  with check (
    client_id = public.my_client_id()
    and exists (
      select 1 from public.client_sessions s
      where s.id = session_id and s.client_id = public.my_client_id()
    )
  );

-- set_logs: coach (20260716000102_set_logs.sql:28)
alter policy "set_logs: coach de su cliente" on public.set_logs
  with check (
    public.can_manage_client(client_id)
    and exists (
      select 1 from public.client_sessions s
      where s.id = set_logs.session_id and s.client_id = set_logs.client_id
    )
  );

-- meal_logs: cliente (20260716000302_meal_logs.sql:35). La app no hace UPDATE (marca y
-- desmarca con insert y delete, nutricion_repo.dart:265-275).
alter policy "meal_logs: cliente corrige los suyos" on public.meal_logs
  with check (
    client_id = public.my_client_id()
    and public.is_my_meal_plan(public.meal_plan_of_meal(meal_id))
  );

-- meal_logs: coach (20260716000302_meal_logs.sql:20). El plan de la comida es del cliente
-- de la fila (meal_plan_of_meal es security definer, como en la policy del cliente).
alter policy "meal_logs: coach de su cliente" on public.meal_logs
  with check (
    public.can_manage_client(client_id)
    and exists (
      select 1 from public.meal_plans mp
      where mp.id = public.meal_plan_of_meal(meal_logs.meal_id)
        and mp.client_id = meal_logs.client_id
    )
  );


-- 5. available_slots: days_ahead acotado ------------------------------------------------------
-- La puede llamar anon, y days_ahead iba sin límite: generate_series de un millón de días
-- por cada horario es un DoS barato. La web pide 14 (api/agenda/slots) y 60 (api/agenda/book),
-- así que el tope es 60 y no recorta nada de lo que usa. Un valor negativo cuenta como 0.
--
-- Cuerpo copiado de 20260722000710_public_booking.sql:51. Solo cambia el fin del
-- generate_series. Firma y permisos (anon) iguales.
create or replace function public.available_slots(p_account uuid, days_ahead int default 14)
returns table (starts_at timestamptz, closer_id uuid)
language sql stable security definer set search_path = ''
as $$
  with slots as (
    select
      ((d::date + cs.start_time + make_interval(mins => n::int * cs.slot_minutes))
        at time zone 'Europe/Madrid') as starts_at,
      cs.closer_id
    from public.closer_schedules cs
    cross join generate_series(current_date,
                               current_date + least(greatest(days_ahead, 0), 60),  -- NUEVO
                               interval '1 day') d
    cross join lateral generate_series(
      0,
      (extract(epoch from (cs.end_time - cs.start_time)) / 60 / cs.slot_minutes)::int - 1
    ) n
    where extract(dow from d) = cs.weekday
      and cs.account_id = p_account
  )
  select s.starts_at, s.closer_id
  from slots s
  where s.starts_at > now() + interval '2 hours'
    and not exists (
      select 1 from public.appointments a
      where a.closer_id = s.closer_id
        and a.starts_at = s.starts_at
        and a.status <> 'cancelada'
        and a.account_id = p_account
    )
  order by s.starts_at
$$;


-- 6. create_invoice: idempotencia por negocio -------------------------------------------------
-- Ya está. El informe cita la versión de 20260722000706_tenant_rpcs_reporting.sql:105, pero
-- la última definición (20261213160503_seguridad_fase_1.sql:404) ya busca la factura con
-- «payment_id = p_payment and account_id = public.current_account_id()». No se redefine; el
-- test 12 comprueba que el admin de A no recibe la factura de un pago de B.


-- 7. Push nativo: search_path vacío y account_id obligatorio -----------------------------------
-- Las dos son RPC del contrato Flutter (push.dart:72, :91): misma firma y mismos permisos.
--
-- register_device_token: cuerpo copiado de 20260803030000_device_tokens.sql:70. Ya estaba
-- todo calificado (public.device_tokens, auth.uid(); trim, coalesce y now son de
-- pg_catalog). Cambia el search_path y, por el NOT NULL de abajo, una salida temprana:
-- sin negocio activo no hay dónde guardar el token. Antes se guardaba con account_id NULL,
-- invisible para todos por la RLS; ahora no se guarda y la llamada no falla (la app la
-- lanza en cuanto hay sesión, también a quien aún no tiene ficha: main.dart:135).
create or replace function public.register_device_token(
  p_token text,
  p_plataforma text,
  p_modelo text default '',
  p_version_app text default ''
) returns void
language plpgsql
security definer
set search_path = ''                                                         -- NUEVO
as $$
begin
  if auth.uid() is null then
    raise exception 'no autenticado';
  end if;
  if coalesce(trim(p_token), '') = '' then
    return;
  end if;
  if public.current_account_id() is null then                                -- NUEVO
    return;
  end if;

  insert into public.device_tokens (user_id, token, plataforma, modelo, version_app)
  values (auth.uid(), trim(p_token), p_plataforma, coalesce(p_modelo, ''), coalesce(p_version_app, ''))
  on conflict (token) do update
    set user_id = auth.uid(),
        plataforma = excluded.plataforma,
        modelo = excluded.modelo,
        version_app = excluded.version_app,
        last_seen_at = now();
end;
$$;

-- unregister_device_token: el cuerpo (20260803030000_device_tokens.sql:104) ya está
-- calificado; solo cambia el search_path.
alter function public.unregister_device_token(text) set search_path = '';

-- 13-dic: 0 de 3 con account_id NULL. Si hubiera alguno, esto falla y no se aplica nada.
alter table public.device_tokens alter column account_id set not null;


-- 8. search_path fijo en las tres funciones que señala el advisor -------------------------------
-- Las tres usan solo cosas de pg_catalog (unnest, count, jsonb_set, to_jsonb, coalesce) y
-- public.landing_config ya calificada, así que no hay nada que calificar: basta con fijarlo.
-- No se redefinen. (Efecto lateral conocido: una función SQL con SET no se «inlinea»; las
-- dos del semáforo solo las llama evaluate_client_risk, una vez al día.)
alter function public.health_level_from(numeric, numeric, numeric) set search_path = '';
alter function public.worst_health_level(text[]) set search_path = '';
alter function public.set_landing_data_key(text, text) set search_path = '';


-- 9. account_by_host: www.<dominio-propio> ------------------------------------------------------
-- Antes, «www.midominio.com» buscaba un negocio con slug 'www' y no encontraba el suyo.
-- Además, el «order by (custom_domain = p_host) desc» ponía primero los NULL (DESC es NULLS
-- FIRST): si otro negocio SIN dominio propio tenía como slug el primer label del dominio
-- («midominio»), ganaba él. Ahora el orden es explícito:
--   0. dominio propio exacto;
--   1. el host es www.<dominio propio>;
--   2. slug = primer label del host (<slug>.enuno.app), como antes.
-- Para los hosts que hoy resuelven bien no cambia nada: la comprobación previa del apartado 9
-- lista los únicos casos que cambian. branding_by_host() la llama, así que hereda el cambio;
-- my_branding() no pasa por aquí (resuelve por el JWT) y no cambia.
--
-- Cuerpo copiado de 20260722000710_public_booking.sql:8. Cambian el where (rama www) y el order by.
create or replace function public.account_by_host(p_host text)
returns uuid language sql stable security definer set search_path = ''
as $$
  select id from public.accounts
  where status = 'active'
    and (custom_domain = p_host
         or (p_host like 'www.%' and custom_domain = substr(p_host, 5))      -- NUEVO
         or slug = split_part(p_host, '.', 1))
  order by case                                                              -- NUEVO
             when custom_domain = p_host then 0
             when p_host like 'www.%' and custom_domain = substr(p_host, 5) then 1
             else 2
           end
  limit 1
$$;

-- landing_by_host tenía su propia copia de la resolución (la de antes), así que con
-- www.<dominio-propio> la marca saldría bien y la página de la agenda no. Ahora usa
-- account_by_host: una sola regla para landing, marca, huecos y reservas.
-- Cuerpo copiado de 20260722000710_public_booking.sql:21. Solo cambia el where de «acc».
create or replace function public.landing_by_host(p_host text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with acc as (
    select * from public.accounts
    where id = public.account_by_host(p_host)                                -- NUEVO
  )
  select case when (select id from acc) is null then null else jsonb_build_object(
    'account_id', (select id from acc),
    'name', (select name from acc),
    'logo_url', (select logo_url from acc),
    'primary_color', (select primary_color from acc),
    'config', coalesce(
      (select data from public.landing_config where account_id = (select id from acc)),
      '{}'::jsonb),
    'stories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'problem', s.problem,
        'video_url', s.video_url, 'notes', s.notes) order by s.created_at)
      from public.success_stories s where s.account_id = (select id from acc)
    ), '[]'::jsonb)
  ) end
$$;


-- 10. A16: índices y policies con (select …) --------------------------------------------------
-- Índices. Antes de añadir, buscados en todas las migraciones:
--   · appointments(closer_id, starts_at): YA EXISTE, es el índice del unique
--     (closer_id, starts_at) de 20260704000002_crm.sql:33. No se añade.
--   · appointments(lead_id): según la revisión de producción ya existe; en las migraciones
--     no aparece, así que la base de CI no lo tiene. No se añade aquí.
--   · leads(status), form_submissions(form_id), form_requests(form_id), payments(plan_id):
--     ningún índice los cubre, ni como prefijo. Tablas pequeñas: sin CONCURRENTLY (no cabe
--     en una transacción) el bloqueo de escritura dura lo que tarde el build.
create index leads_status_idx on public.leads (status);
create index form_submissions_form_id_idx on public.form_submissions (form_id);
create index form_requests_form_id_idx on public.form_requests (form_id);
create index payments_plan_id_idx on public.payments (plan_id);

-- Policies. Una llamada a una función dentro de una policy se evalúa por fila; envuelta en
-- (select …) Postgres la calcula una vez por consulta (InitPlan). current_account_id() y
-- my_role() no dependen de la fila y son STABLE, así que el resultado es el mismo.
--
-- Cómo, para no cambiar nada más:
--   · ALTER POLICY, no DROP + CREATE: nombre, comando, roles y permissive/restrictive no se
--     tocan (ALTER no los cambia), y no hay un instante sin policy.
--   · Las expresiones salen de pg_policies con search_path vacío: Postgres las escribe con
--     todo calificado (public.my_role(), 'admin'::public.app_role…), y así se vuelven a leer
--     igual. Se sustituye texto: «public.my_role()» → «( SELECT public.my_role() AS my_role)»,
--     que es como Postgres escribe (select public.my_role()). Las que ya lo estaban se
--     respetan.
--   · Después de cada ALTER se vuelve a leer la policy: tiene que salir EXACTAMENTE el texto
--     esperado, con los mismos roles, comando y tipo. Si no, o si el ALTER falla, se deshace
--     esa policy sola (subtransacción) y se lista en un WARNING al final. Un bloqueo o un
--     deadlock sí abortan la migración entera.
--   · Solo esquema public (las de storage no llaman a estas funciones). Las que esta misma
--     migración ha escrito ya van envueltas o no llevan estas funciones.
-- Fuera de alcance, a propósito: auth.uid() y my_client_id() también se podrían envolver
-- (el advisor avisa de auth.uid()); el bucle está escrito para añadirlas a la lista.
do $$
declare
  v_path     text := current_setting('search_path');
  c_cuenta   constant text := '( SELECT public.current_account_id() AS current_account_id)';
  c_rol      constant text := '( SELECT public.my_role() AS my_role)';
  r          record;
  d          record;
  v_qual     text;
  v_check    text;
  v_sql      text;
  v_hechas   int := 0;
  v_saltadas text[] := '{}';
begin
  perform set_config('search_path', '', true);

  for r in
    select p.tablename, p.policyname, p.permissive, p.roles, p.cmd, p.qual, p.with_check
      from pg_catalog.pg_policies p
     where p.schemaname = 'public'
       and (coalesce(p.qual, '') || ' ' || coalesce(p.with_check, ''))
           ~ 'public\.(current_account_id|my_role)\(\)'
     order by p.tablename, p.policyname
  loop
    -- aparta las ya envueltas, envuelve el resto y devuelve las apartadas
    v_qual := replace(replace(replace(replace(replace(replace(r.qual,
                c_cuenta, E'\x01'), c_rol, E'\x02'),
                'public.current_account_id()', c_cuenta), 'public.my_role()', c_rol),
                E'\x01', c_cuenta), E'\x02', c_rol);
    v_check := replace(replace(replace(replace(replace(replace(r.with_check,
                c_cuenta, E'\x01'), c_rol, E'\x02'),
                'public.current_account_id()', c_cuenta), 'public.my_role()', c_rol),
                E'\x01', c_cuenta), E'\x02', c_rol);

    continue when v_qual is not distinct from r.qual
              and v_check is not distinct from r.with_check;

    -- solo las cláusulas que tenía y que cambian (una de INSERT no tiene USING, una de
    -- SELECT o DELETE no tiene WITH CHECK, y un UPDATE sin WITH CHECK sigue sin él)
    v_sql := format('alter policy %I on public.%I', r.policyname, r.tablename);
    if v_qual is distinct from r.qual then
      v_sql := v_sql || format(' using (%s)', v_qual);
    end if;
    if v_check is distinct from r.with_check then
      v_sql := v_sql || format(' with check (%s)', v_check);
    end if;

    begin
      execute v_sql;

      select p.permissive, p.roles, p.cmd, p.qual, p.with_check into d
        from pg_catalog.pg_policies p
       where p.schemaname = 'public'
         and p.tablename = r.tablename
         and p.policyname = r.policyname;

      if d.qual is distinct from v_qual
         or d.with_check is distinct from v_check
         or d.permissive is distinct from r.permissive
         or d.roles is distinct from r.roles
         or d.cmd is distinct from r.cmd then
        raise exception 'no se lee igual después de reescribirla';
      end if;
      v_hechas := v_hechas + 1;
    exception
      when lock_not_available or deadlock_detected then
        raise;
      when others then
        v_saltadas := v_saltadas
          || format('%s · %s (%s)', r.tablename, r.policyname, sqlerrm);
    end;
  end loop;

  perform set_config('search_path', v_path, true);

  raise notice 'A16: % policies pasan a (select …)', v_hechas;
  if cardinality(v_saltadas) > 0 then
    raise warning 'A16: se quedan como estaban (revisar a mano): %',
      array_to_string(v_saltadas, ' | ');
  end if;
end;
$$;


-- 11. Buckets: lista blanca de MIME ------------------------------------------------------------
-- Hasta ahora el tipo lo decidía quien subía: un text/html o un image/svg+xml (que lleva
-- script) se servía con ese tipo desde el dominio de Storage. Nunca text/html ni
-- image/svg+xml, y sin comodines (image/* incluiría svg+xml). El límite de 10 MB no cambia.
--
-- Las listas son EXACTAMENTE las que la web comprueba en el navegador antes de subir
-- (cambio paralelo en sus componentes): lo que una acepte y el otro no, falla tarde y sin
-- explicación. Si se cambia una, se cambia la otra (y el test 12).
--
-- fotos-progreso: solo imágenes rasterizadas. La app sube jpeg, png, webp y heic
-- (subir_imagen.dart:_tipoPor); heif y gif son los otros formatos de foto que da un móvil
-- o un navegador.
update storage.buckets
   set allowed_mime_types = array[
     'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']
 where id = 'fotos-progreso';

-- adjuntos-chat: las mismas imágenes, PDF, audio y vídeo comunes.
--   · Audio, imprescindible: la web graba notas de voz (thread-chat.tsx, MediaRecorder) y
--     cada navegador las da en un formato: webm (Chrome, Edge), ogg (Firefox) y mp4
--     (Safari). mpeg, aac y wav cubren los audios que se adjuntan desde el móvil. La web
--     quita los parámetros de códec («audio/webm;codecs=opus» → «audio/webm») antes de
--     subir, así que aquí van sin ellos.
--   · Vídeo común (mp4, quicktime del iPhone, webm): en un chat de entrenamiento el
--     cliente manda vídeos de su técnica, y hoy ya se pueden adjuntar. No ejecuta nada en
--     el navegador y el tope de 10 MB lo deja en clips cortos.
--   · Dejan de poder subirse: los documentos de Office, el texto plano y cualquier tipo
--     desconocido (también un fichero con type vacío, que llega como
--     application/octet-stream). La comprobación previa del apartado 11 dice si alguien
--     los usa.
update storage.buckets
   set allowed_mime_types = array[
     'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
     'application/pdf',
     'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac', 'audio/wav',
     'video/mp4', 'video/quicktime', 'video/webm']
 where id = 'adjuntos-chat';


-- 12. Policies de reservas: recursión -------------------------------------------------------
-- No se tocan. «group_sessions: cliente ve sus reservadas» lee session_bookings, y la policy
-- de lectura de session_bookings (y la de session_waitlist) lee group_sessions. Postgres
-- expande las policies al reescribir la consulta, antes de evaluar nada, así que cualquier
-- SELECT de authenticated (cliente o staff) sobre esas tres tablas, y cualquier UPDATE o
-- DELETE con WHERE sobre group_sessions, debería fallar con 42P17 «infinite recursion
-- detected in policy for relation …». Las RPC security definer (book_group_session,
-- available_group_sessions, session_roster…) no lo notan: saltan la RLS.
-- CI lo confirmó (13-dic). El arreglo va en su propia migración,
-- 20261213220743_reservas_sin_recursion.sql: un helper security definer rompe el ciclo,
-- sin quitar condiciones. El test 12 comprueba ya el comportamiento arreglado.
