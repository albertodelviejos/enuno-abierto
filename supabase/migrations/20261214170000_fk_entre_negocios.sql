-- FK entre negocios: ninguna fila de un negocio puede apuntar a una fila de otro
--
-- SIN APLICAR. Añade dos funciones de trigger y 87 constraint triggers (58 en tablas hijas,
-- 29 en tablas madre), y reescribe el cuerpo de assign_coach para que siga dando el mismo
-- error (paso 5: misma firma, mismos permisos). No cambia ninguna tabla, columna, FK,
-- policy ni firma de RPC: los tipos de src/lib/supabase/database.types.ts no cambian,
-- PostgREST ve las mismas relaciones y la app Flutter lee lo mismo. La web tampoco cambia:
-- se puede aplicar antes o después del merge.
--
-- EL HUECO. Una FK se salta la RLS: Postgres comprueba que la fila madre existe, no de
-- quién es. tenant_isolation obliga a que la fila hija sea del negocio activo, pero no
-- mira a qué apunta, y la mayoría de las policies de escritura solo miran el rol. Un
-- admin de A podía poner a un cliente de A el plan de B, colgar una clase de A de un
-- programa de B o asignarle un coach de B. Y con service role o desde una RPC security
-- definer no había ni policy.
--
-- INVENTARIO (producción, 14-dic, solo lectura): 102 FK de una columna entre tablas con
-- account_id (sin contar las que van a accounts), en 58 tablas hijas; 23 de ellas van a
-- profiles. Ninguna es compuesta y todas apuntan a «id». Por cómo se escriben hoy:
--   (a) 28 ya las cubre la policy o una función que mira la madre (can_manage_client,
--       can_access_thread, can_manage_meal_plan, un exists sobre la madre…). Entre
--       ellas program_sessions.program_id, desde 20261214135108;
--   (b) 17 solo se escriben con service role o desde RPC security definer que fijan el
--       negocio (book_group_session, create_invoice, set_booking_attendance,
--       evaluate_achievements, crons, webhooks de Stripe);
--   (c) 57 abiertas: la policy solo mira el rol, o mira el negocio de la fila y no el de
--       la madre. Entre ellas, clients.plan_id/lead_id/payment_option_id/coach_id,
--       group_sessions.program_id, appointments.lead_id, payments.*, chat_reads.thread_id
--       (por UPDATE), plan_checkpoints.*, recipe_ingredients.*, y las que van a los
--       catálogos (exercises, foods, metric_defs) o a profiles. La tabla entera, FK por FK,
--       está en la descripción de la PR.
-- Filas que hoy apuntan a otro negocio: 0 en las 79 FK que no van a profiles. En las de
-- profiles, 6, todas en el negocio «enuno» y de julio, de perfiles que luego pasaron a
-- «alejandro»: clients.coach_id 2, notifications.user_id 2, impersonations.target_id 1,
-- personal_boards.user_id 1. Esta migración no las toca ni le estorban (ver abajo).
--
-- POR QUÉ UN TRIGGER Y NO UNA FK COMPUESTA (account_id, col) → madre(account_id, id).
-- La FK compuesta también la aplica la base en todos los caminos, pero:
--   · Cambia las relaciones que ve PostgREST. Cinco FK son 1:1 hoy porque su columna es
--     única (client_internal.client_id, chat_threads.client_id/program_id,
--     contracts.client_id, invoices.payment_id, pack_uses.booking_id): con
--     (account_id, col) dejan de serlo, y `clients.select("*, client_internal(*)")`
--     (clientes/page.tsx, client-detail.ts) pasaría a devolver una lista en vez de un
--     objeto. Lo mismo con las tablas puente que PostgREST usa para relaciones N:M
--     (client_achievements, session_waitlist, checkin_goal_values, chat_reads…).
--     Se arregla con más índices únicos, pero es cambiar el contrato con la app Flutter
--     (AGENTS.md: cambiar y quitar, no), y los tipos generados cambian en ~100 sitios.
--   · Hacen falta ~30 índices únicos (account_id, id) nuevos y tirar y rehacer 102 FK,
--     con bloqueo exclusivo de cada par de tablas.
--   · No sirve para los catálogos globales-o-propios (exercises, foods, metric_defs,
--     achievement_defs): una fila global tiene account_id NULL y vale para todos.
--   · Ni para profiles: el perfil de un miembro del equipo tiene UN negocio
--     (profiles.account_id), pero puede ser NULL (perfil sin negocio) y cambiar con
--     service role (/api/ops/access, /api/equipo/crear). Con FK compuesta, cambiar de
--     negocio a alguien con historial (tareas, avisos, clientes) sería imposible sin
--     reescribir ese historial, y las 6 filas de arriba impedirían crear 4 de las FK.
-- El trigger da la misma garantía en escritura (salta también con service role y dentro
-- de una RPC security definer: no es RLS), no cambia nada de lo que se ve desde fuera, y
-- con una regla cubre los tres casos:
--   · madre de negocio: tiene que ser del negocio de la fila hija;
--   · catálogo (account_id NULL): una fila global vale para cualquiera;
--   · profiles: el perfil tiene que ser del negocio de la fila (uno sin negocio no vale).
-- Lo que la FK compuesta haría y el trigger no: comprobar las filas que ya existen. Por
-- eso el paso 2 de abajo las cuenta y para la migración si hay alguna (salvo profiles).
--
-- CÓMO FUNCIONA.
--   · tenant_fk, en cada tabla hija: al insertar, o al cambiar una FK o el account_id,
--     comprueba cada FK que se le pasa por argumento (pares columna, tabla madre). Una
--     columna que no cambia no se mira: las 6 filas antiguas se pueden seguir editando en
--     todo lo demás, y si se les cambia el coach, tiene que ser uno de su negocio.
--   · tenant_fk_parent, en cada tabla madre salvo profiles: si cambia su account_id, no
--     puede quedar ninguna fila hija de otro negocio apuntándole. Las hijas las busca en
--     pg_constraint, así que una FK nueva a esa madre queda cubierta sin tocar nada. En
--     profiles no está a propósito: mover a alguien de negocio deja su historial donde
--     estaba.
--   · Los dos son constraint triggers DEFERRABLE INITIALLY IMMEDIATE: saltan al final de
--     cada sentencia, como una FK. Para mover a otro negocio un árbol entero (un plan y
--     sus opciones de pago, por ejemplo) se hace en una transacción con
--     `set constraints all deferred`, y se comprueba al hacer commit.
--   · Una FK nueva entre tablas de negocio tiene que entrar en el tenant_fk de su tabla
--     (drop trigger + create, CREATE OR REPLACE no vale con constraint triggers): si no,
--     falla supabase/tests/16_fk_entre_negocios_test.sql, que dice cuál falta.
--
-- CONTRATO FLUTTER (supabase/tests/09_contrato_movil_test.sql). Nada de lo que comprueba
-- cambia. Llevan trigger nuevo estas tablas suyas: clients, client_sessions, set_logs,
-- client_metrics, chat_threads, chat_thread_messages, chat_reads, meal_plans,
-- meal_plan_days, meals, meal_alternatives, meal_logs, progress_photos, client_constraints,
-- client_achievements (tenant_fk) y exercises, metric_defs, achievement_defs, recipes
-- (tenant_fk_parent). La app escribe en set_logs, chat_thread_messages, chat_reads,
-- progress_photos, client_metrics y meal_logs, siempre apuntando a filas de su negocio
-- (sus sesiones, sus hilos, su plan, ejercicios y métricas globales o de su negocio): no
-- le afecta. Lo único que cambia es que una escritura que apuntara a otro negocio, y que
-- antes entraba, ahora falla con 23503 (foreign_key_violation; PostgREST responde 409).
--
-- Comprobar ANTES en producción:
--   · 0 filas que apunten a otro negocio fuera de profiles. El paso 2 lo comprueba solo y
--     para la migración si hay alguna; para verlo antes, el mismo bucle está en la PR.
--   · Las que van a profiles (14-dic: 6). No paran la migración; el paso 2 las cuenta en
--     un NOTICE. Qué hacer con ellas, en la PR. No hace falta para aplicar esto.
--   · No hay ya triggers con estos nombres:
--       select count(*) from pg_trigger where tgname in ('tenant_fk', 'tenant_fk_parent');
--     → 0
--   · El cuerpo de assign_coach que se reescribe es el del repo:
--       select md5(prosrc) from pg_proc where oid = 'public.assign_coach(uuid,uuid)'::regprocedure;
--     → 6c3eaf7387f7ad5ff3bf62e465d8b3af (20261213202806_logica_en_sql.sql)
--
-- Comprobar DESPUÉS:
--   · select tgname, count(*) from pg_trigger
--      where tgname in ('tenant_fk', 'tenant_fk_parent') group by 1;
--     → tenant_fk 58, tenant_fk_parent 29
--   · Las dos funciones son security definer y nadie tiene EXECUTE:
--       select proname, prosecdef, proacl from pg_proc
--        where proname in ('check_tenant_fk', 'check_tenant_fk_parent');
--   · assign_coach: md5(prosrc) → 70482fa4b87fbcf6640f3cf48ef0f8e8, y sigue sin security
--     definer y con EXECUTE solo para authenticated y service_role.

set local lock_timeout = '5s';


-- 1. Las dos funciones -------------------------------------------------------------------------

-- Fila hija: sus argumentos son pares (columna, tabla madre). Security definer para ver la
-- madre aunque la RLS se la oculte a quien escribe: lo que se compara es el negocio de la
-- madre, no si se ve. Que la madre exista lo comprueba la FK (sus triggers van antes por
-- nombre: «RI_ConstraintTrigger…» < «tenant_fk»), así que aquí solo se mira el negocio.
create function public.check_tenant_fk()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_nueva  jsonb;
  v_vieja  jsonb;
  v_cambia_negocio boolean := false;
  v_col    text;
  v_madre  text;
  v_mal    boolean;
begin
  if tg_nargs = 0 or tg_nargs % 2 <> 0 then
    raise exception 'check_tenant_fk en %: los argumentos van por pares (columna, tabla madre)',
      tg_table_name;
  end if;

  if tg_op = 'UPDATE' then
    v_nueva := to_jsonb(new);
    v_vieja := to_jsonb(old);
    v_cambia_negocio := new.account_id is distinct from old.account_id;
  end if;

  for i in 0 .. tg_nargs / 2 - 1 loop
    v_col   := tg_argv[2 * i];
    v_madre := tg_argv[2 * i + 1];

    -- En un UPDATE solo se mira lo que cambia: la columna o el negocio de la fila.
    continue when tg_op = 'UPDATE'
              and not v_cambia_negocio
              and (v_nueva -> v_col) is not distinct from (v_vieja -> v_col);

    -- Mal si la madre es de otro negocio. account_id NULL en la madre es una fila global
    -- de catálogo y vale para todos, salvo en profiles, donde es un perfil sin negocio.
    -- Con la columna a NULL no hay madre y no sale nada.
    execute format(
      'select exists (select 1 from public.%I m
                       where m.id = ($1).%I
                         and m.account_id is distinct from ($1).account_id
                         and (m.account_id is not null or $2))',
      v_madre, v_col)
      into v_mal
      using new, v_madre = 'profiles';

    if v_mal then
      raise exception '%.% apunta a una fila de % de otro negocio', tg_table_name, v_col, v_madre
        using errcode = '23503',
              hint = 'Una fila solo puede apuntar a filas de su mismo negocio.';
    end if;
  end loop;

  return null;
end;
$$;

-- Fila madre: si cambia de negocio, ninguna fila de otro negocio puede seguir apuntándole.
-- Las FK que llegan a esta tabla salen de pg_constraint (solo se ejecuta cuando cambia el
-- account_id de una madre, que en la web no pasa nunca: tenant_isolation no lo deja).
create function public.check_tenant_fk_parent()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  r      record;
  v_mal  boolean;
begin
  -- Sin cambio de negocio, o una fila de catálogo que pasa a ser global: vale para todos.
  if new.account_id is not distinct from old.account_id or new.account_id is null then
    return null;
  end if;

  for r in
    select h.relname as hija, ha.attname as col, ma.attname as ref
      from pg_catalog.pg_constraint c
      join pg_catalog.pg_class h on h.oid = c.conrelid
      join pg_catalog.pg_attribute ha on ha.attrelid = c.conrelid and ha.attnum = c.conkey[1]
      join pg_catalog.pg_attribute ma on ma.attrelid = c.confrelid and ma.attnum = c.confkey[1]
     where c.contype = 'f'
       and c.confrelid = tg_relid
       and cardinality(c.conkey) = 1
       and h.relnamespace = 'public'::regnamespace
       and exists (select 1 from pg_catalog.pg_attribute x
                    where x.attrelid = c.conrelid and x.attname = 'account_id'
                      and not x.attisdropped)
  loop
    execute format(
      'select exists (select 1 from public.%I h
                       where h.%I = ($1).%I
                         and h.account_id is distinct from ($1).account_id)',
      r.hija, r.col, r.ref)
      into v_mal
      using new;

    if v_mal then
      raise exception '% no puede cambiar de negocio: %.% de otro negocio apunta a esta fila',
        tg_table_name, r.hija, r.col
        using errcode = '23503',
              hint = 'Para mover un árbol entero de negocio: set constraints all deferred, '
                     'y todo en la misma transacción.';
    end if;
  end loop;

  return null;
end;
$$;

-- Son de trigger: nadie tiene que poder llamarlas (y Supabase da EXECUTE por defecto).
revoke execute on function public.check_tenant_fk() from public, anon, authenticated;
revoke execute on function public.check_tenant_fk_parent() from public, anon, authenticated;


-- 2. Lo que ya hay escrito ---------------------------------------------------------------------
-- El trigger no mira las filas que ya existen. Fuera de profiles, si alguna apunta a otro
-- negocio, la migración se para aquí: hay que decidir qué hacer con ella antes. Las de
-- profiles se cuentan y se dejan (ver la cabecera).
do $$
declare
  r          record;
  v_n        bigint;
  v_mal      text[] := '{}';
  v_perfiles bigint := 0;
begin
  for r in
    select h.relname as hija, ha.attname as col, m.relname as madre
      from pg_catalog.pg_constraint c
      join pg_catalog.pg_class h on h.oid = c.conrelid
      join pg_catalog.pg_class m on m.oid = c.confrelid
      join pg_catalog.pg_attribute ha on ha.attrelid = c.conrelid and ha.attnum = c.conkey[1]
     where c.contype = 'f'
       and h.relnamespace = 'public'::regnamespace and h.relkind = 'r'
       and m.relnamespace = 'public'::regnamespace and m.relname <> 'accounts'
       and exists (select 1 from pg_catalog.pg_attribute x
                    where x.attrelid = h.oid and x.attname = 'account_id' and not x.attisdropped)
       and exists (select 1 from pg_catalog.pg_attribute x
                    where x.attrelid = m.oid and x.attname = 'account_id' and not x.attisdropped)
  loop
    execute format(
      'select count(*) from public.%I h join public.%I m on m.id = h.%I
        where m.account_id is distinct from h.account_id
          and (m.account_id is not null or %L = ''profiles'')',
      r.hija, r.madre, r.col, r.madre)
      into v_n;
    if v_n > 0 and r.madre = 'profiles' then
      v_perfiles := v_perfiles + v_n;
    elsif v_n > 0 then
      v_mal := v_mal || format('%s.%s → %s: %s', r.hija, r.col, r.madre, v_n);
    end if;
  end loop;

  if cardinality(v_mal) > 0 then
    raise exception 'Hay filas que ya apuntan a otro negocio: %', array_to_string(v_mal, '; ')
      using hint = 'Decidir qué hacer con ellas antes de aplicar esta migración (ver la PR).';
  end if;
  raise notice 'Filas que apuntan a un perfil de otro negocio (se quedan como están): %',
    v_perfiles;
end;
$$;


-- 3. Tablas hijas: una FK que apunte a otro negocio no entra -----------------------------------
-- Un trigger por tabla con todas sus FK a tablas de negocio, primero las de negocio y
-- catálogo y después las de profiles. Se dispara al insertar y al cambiar el account_id o
-- cualquiera de esas columnas.

create constraint trigger tenant_fk
  after insert or update of account_id, lead_id, closer_id on public.appointments
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('lead_id', 'leads', 'closer_id', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, sender_id on public.chat_broadcasts
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('sender_id', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, thread_id on public.chat_reads
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('thread_id', 'chat_threads');

create constraint trigger tenant_fk
  after insert or update of account_id, thread_id on public.chat_thread_messages
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('thread_id', 'chat_threads');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id, program_id on public.chat_threads
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('client_id', 'clients', 'program_id', 'programs');

create constraint trigger tenant_fk
  after insert or update of account_id, checkin_id, client_id, goal_id
  on public.checkin_goal_values
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'checkin_id', 'client_checkins',
    'client_id', 'clients',
    'goal_id', 'client_goals');

create constraint trigger tenant_fk
  after insert or update of account_id, achievement_id, client_id
  on public.client_achievements
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'achievement_id', 'achievement_defs',
    'client_id', 'clients');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id, created_by on public.client_calls
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('client_id', 'clients', 'created_by', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, checkpoint_id, client_id on public.client_checkins
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'checkpoint_id', 'plan_checkpoints',
    'client_id', 'clients');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id, exercise_id on public.client_constraints
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'client_id', 'clients',
    'exercise_id', 'exercises');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id on public.client_goals
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('client_id', 'clients');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id, health_override_by
  on public.client_internal
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'client_id', 'clients',
    'health_override_by', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id, metric_id on public.client_metrics
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'client_id', 'clients',
    'metric_id', 'metric_defs');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id, program_id on public.client_programs
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('client_id', 'clients', 'program_id', 'programs');

create constraint trigger tenant_fk
  after insert or update of account_id, assignment_id, client_id on public.client_sessions
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'assignment_id', 'client_programs',
    'client_id', 'clients');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id, session_id on public.client_task_logs
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'client_id', 'clients',
    'session_id', 'client_sessions');

create constraint trigger tenant_fk
  after insert or update of account_id, lead_id, payment_option_id, plan_id, referred_by,
                            archived_by, coach_id, health_override_by
  on public.clients
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'lead_id', 'leads',
    'payment_option_id', 'plan_payment_options',
    'plan_id', 'plans',
    'referred_by', 'clients',
    'archived_by', 'profiles',
    'coach_id', 'profiles',
    'health_override_by', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, closer_id on public.closer_schedules
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('closer_id', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, author_id on public.community_posts
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('author_id', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, week_id, assignee_id on public.content_pieces
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'week_id', 'content_weeks',
    'assignee_id', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id on public.contracts
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('client_id', 'clients');

create constraint trigger tenant_fk
  after insert or update of account_id, course_id on public.course_lessons
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('course_id', 'courses');

create constraint trigger tenant_fk
  after insert or update of account_id, checkpoint_id, client_id, form_id
  on public.form_requests
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'checkpoint_id', 'plan_checkpoints',
    'client_id', 'clients',
    'form_id', 'forms');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id, form_id, request_id
  on public.form_submissions
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'client_id', 'clients',
    'form_id', 'forms',
    'request_id', 'form_requests');

create constraint trigger tenant_fk
  after insert or update of account_id, user_id on public.google_tokens
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('user_id', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, program_id, coach_id on public.group_sessions
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('program_id', 'programs', 'coach_id', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, admin_id, target_id on public.impersonations
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('admin_id', 'profiles', 'target_id', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id, payment_id on public.invoices
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('client_id', 'clients', 'payment_id', 'payments');

create constraint trigger tenant_fk
  after insert or update of account_id, referred_by on public.leads
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('referred_by', 'clients');

create constraint trigger tenant_fk
  after insert or update of account_id, meal_id, recipe_id on public.meal_alternatives
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('meal_id', 'meals', 'recipe_id', 'recipes');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id, meal_id on public.meal_logs
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('client_id', 'clients', 'meal_id', 'meals');

create constraint trigger tenant_fk
  after insert or update of account_id, plan_id on public.meal_plan_days
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('plan_id', 'meal_plans');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id on public.meal_plans
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('client_id', 'clients');

create constraint trigger tenant_fk
  after insert or update of account_id, day_id, recipe_id on public.meals
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'day_id', 'meal_plan_days',
    'recipe_id', 'recipes');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id, meeting_id on public.meeting_cases
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('client_id', 'clients', 'meeting_id', 'meetings');

create constraint trigger tenant_fk
  after insert or update of account_id, user_id on public.member_terms
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('user_id', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, owner_id on public.message_templates
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('owner_id', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, user_id on public.notifications
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('user_id', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id on public.onboarding_links
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('client_id', 'clients');

create constraint trigger tenant_fk
  after insert or update of account_id, booking_id, pack_id on public.pack_uses
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'booking_id', 'session_bookings',
    'pack_id', 'session_packs');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id on public.payment_failures
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('client_id', 'clients');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id, lead_id, plan_id on public.payments
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'client_id', 'clients',
    'lead_id', 'leads',
    'plan_id', 'plans');

create constraint trigger tenant_fk
  after insert or update of account_id, user_id on public.personal_boards
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('user_id', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, form_id, plan_id on public.plan_checkpoints
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('form_id', 'forms', 'plan_id', 'plans');

create constraint trigger tenant_fk
  after insert or update of account_id, plan_id on public.plan_payment_options
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('plan_id', 'plans');

create constraint trigger tenant_fk
  after insert or update of account_id, assignment_id, program_message_id
  on public.program_message_sends
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'assignment_id', 'client_programs',
    'program_message_id', 'program_messages');

create constraint trigger tenant_fk
  after insert or update of account_id, program_id on public.program_messages
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('program_id', 'programs');

create constraint trigger tenant_fk
  after insert or update of account_id, program_id on public.program_sessions
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('program_id', 'programs');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id on public.progress_photos
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('client_id', 'clients');

create constraint trigger tenant_fk
  after insert or update of account_id, food_id, recipe_id on public.recipe_ingredients
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('food_id', 'foods', 'recipe_id', 'recipes');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id on public.reminder_sends
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('client_id', 'clients');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id, pack_id, session_id
  on public.session_bookings
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'client_id', 'clients',
    'pack_id', 'session_packs',
    'session_id', 'group_sessions');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id, created_by on public.session_packs
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('client_id', 'clients', 'created_by', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id, session_id on public.session_waitlist
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'client_id', 'clients',
    'session_id', 'group_sessions');

create constraint trigger tenant_fk
  after insert or update of account_id, client_id, exercise_id, session_id
  on public.set_logs
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'client_id', 'clients',
    'exercise_id', 'exercises',
    'session_id', 'client_sessions');

create constraint trigger tenant_fk
  after insert or update of account_id, assignee_id, created_by on public.tasks
  deferrable initially immediate for each row
  execute function public.check_tenant_fk(
    'assignee_id', 'profiles',
    'created_by', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, user_id on public.team_invoices
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('user_id', 'profiles');

create constraint trigger tenant_fk
  after insert or update of account_id, user_id on public.vacations
  deferrable initially immediate for each row
  execute function public.check_tenant_fk('user_id', 'profiles');


-- 4. Tablas madre: no pueden cambiar de negocio dejando atrás a sus hijas ------------------------
-- Todas las que reciben alguna FK de otra tabla de negocio, menos profiles (ver la cabecera).
-- Iguales las 29: solo cambia la tabla.
do $$
declare
  t text;
begin
  foreach t in array array[
    'achievement_defs', 'chat_threads', 'client_checkins', 'client_goals',
    'client_programs', 'client_sessions', 'clients', 'content_weeks', 'courses',
    'exercises', 'foods', 'form_requests', 'forms', 'group_sessions', 'leads',
    'meal_plan_days', 'meal_plans', 'meals', 'meetings', 'metric_defs', 'payments',
    'plan_checkpoints', 'plan_payment_options', 'plans', 'program_messages', 'programs',
    'recipes', 'session_bookings', 'session_packs'
  ] loop
    execute format(
      'create constraint trigger tenant_fk_parent after update of account_id on public.%I
         deferrable initially immediate for each row
         execute function public.check_tenant_fk_parent()', t);
  end loop;
end;
$$;


-- 5. assign_coach: el mismo error que antes -----------------------------------------------------
-- Hacía el UPDATE primero y comprobaba el coach después (para que una ficha ajena siguiera
-- dando 'Cliente no encontrado'). Con tenant_fk, el UPDATE ya no deja poner un coach de otro
-- negocio, y el error salía del trigger antes de llegar a la comprobación: la web, que enseña
-- error.message tal cual, habría pasado de «El coach no es del equipo de este negocio» a
-- «clients.coach_id apunta a una fila de profiles de otro negocio»
-- (supabase/tests/11_logica_en_sql_test.sql, test 40).
--
-- Ahora la ficha se busca primero con SELECT … FOR UPDATE, que ve exactamente las mismas
-- filas que el UPDATE (las policies de SELECT y el USING de las de UPDATE). Una ficha ajena
-- sigue dando 'Cliente no encontrado', el coach se comprueba antes de escribir y el UPDATE
-- conserva su WITH CHECK. Misma firma, invoker como antes y CREATE OR REPLACE conserva los
-- permisos. No está en el contrato de la app Flutter.
-- Cuerpo copiado de 20261213202806_logica_en_sql.sql (su última definición).
create or replace function public.assign_coach(p_client uuid, p_coach uuid)
returns void
language plpgsql
set search_path to ''
as $$
declare
  v_name text;
  v_account uuid;
begin
  select c.full_name, c.account_id into v_name, v_account                -- NUEVO: antes,
    from public.clients c                                                -- el update iba
   where c.id = p_client                                                 -- aquí
     for update;
  if not found then
    raise exception 'Cliente no encontrado' using errcode = 'P0002';
  end if;

  -- El coach tiene que ser del equipo del negocio de la ficha: si no, la ficha quedaría
  -- con un coach ajeno y el aviso le llegaría a alguien de otro negocio.
  if p_coach is not null and not exists (
    select 1 from public.profiles p
     where p.id = p_coach
       and p.account_id = v_account
       and p.role in ('admin', 'coach')
  ) then
    raise exception 'El coach no es del equipo de este negocio' using errcode = '42501';
  end if;

  update public.clients c                                                -- NUEVO: después
     set coach_id = p_coach,                                             -- de comprobar
         status = case
                    when p_coach is not null and c.status = 'por_asignar' then 'activo'
                    else c.status
                  end
   where c.id = p_client;

  if p_coach is not null then
    insert into public.notifications (user_id, title, body, link)
    values (p_coach, 'Nuevo cliente asignado', v_name, '/clientes/' || p_client::text);
  end if;
end;
$$;
