-- FK entre negocios — 20261214170000_fk_entre_negocios.sql
--
-- Una fila de un negocio no puede apuntar, por una FK, a una fila de otro.
--
-- Estructura (1-4): meta-tests al estilo de 00_tenant_structure_test.sql. Fallan si mañana
-- aparece una FK entre tablas de negocio que no pasa por el trigger tenant_fk de su tabla,
-- o una tabla madre sin tenant_fk_parent, y dicen cuál. Son los que sostienen la garantía
-- para las 102 FK: el trigger es una sola función, y lo que puede fallar FK a FK es que no
-- esté enganchada o lo esté con la columna o la madre equivocadas.
--
-- Comportamiento (5-): la función por cada camino de escritura y cada tipo de madre:
--   · como admin y como coach de A, por la API (FK que hoy solo miran el rol);
--   · como cliente de A, por donde escribe la app Flutter (set_logs, chat_reads);
--   · con service role y como dueño de las tablas (el camino de las RPC security definer);
--   · madre de negocio, catálogo global-o-propio (exercises, foods) y profiles;
--   · la madre que cambia de negocio, en directo y en diferido;
--   · una fila antigua que ya apuntaba fuera, como las 6 de producción, se sigue editando.
--
-- Negocios: A = f6a…01, B = f6b…02.
-- Gente de A: admin (…a1), coach Ana (…a2), cliente C1 con usuario (…c1).
-- De B: admin (…b1). Sin negocio: perfil huérfano (…d1).
-- A: planes PA y PA2 (PA2 con una opción de pago), lead LA, programa PRA, receta RA,
--    alimento propio FA, ejercicio propio EA, cliente C1 con sesión S1 e hilo directo HA
--    (con su chat_reads), y C2, una ficha antigua con coach de B.
-- B: plan PB, lead LB, programa PRB, receta RB, alimento FB, ejercicio EB, cliente CB con
--    hilo HB.
-- Globales (account_id NULL): alimento FG, ejercicio EG.

begin;
select plan(39);

-- Estructura -----------------------------------------------------------------------------

-- 1. Toda FK entre tablas de negocio pasa por el tenant_fk de su tabla, con su columna y su
--    madre, al insertar y al cambiar la columna o el account_id
select is(
  (with tenant as (
     select c.oid
       from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        and exists (select 1 from pg_attribute a
                     where a.attrelid = c.oid and a.attname = 'account_id' and not a.attisdropped)
   ), fk as (
     select con.conrelid, con.confrelid, con.conkey, con.confkey,
            h.relname || '.' || coalesce(ha.attname, '?') || ' → ' || m.relname as nombre,
            ha.attname as col, m.relname as madre, ma.attname as ref
       from pg_constraint con
       join pg_class h on h.oid = con.conrelid
       join pg_class m on m.oid = con.confrelid
       left join pg_attribute ha
              on ha.attrelid = con.conrelid and ha.attnum = con.conkey[1]
             and cardinality(con.conkey) = 1
       left join pg_attribute ma
              on ma.attrelid = con.confrelid and ma.attnum = con.confkey[1]
             and cardinality(con.confkey) = 1
      where con.contype = 'f'
        and con.conrelid in (select oid from tenant)
        and con.confrelid in (select oid from tenant)
        and con.confrelid <> 'public.accounts'::regclass
   ), trg as (
     select t.tgrelid, t.tgattr::int2[] as cols, t.tgnargs,
            string_to_array(encode(t.tgargs, 'escape'), '\000') as args
       from pg_trigger t
      where t.tgname = 'tenant_fk' and not t.tgisinternal and t.tgenabled = 'O'
        and t.tgconstraint <> 0 and t.tgdeferrable
        and t.tgtype & 1 = 1      -- for each row
        and t.tgtype & 66 = 0     -- after (ni before ni instead of)
        and t.tgtype & 4 = 4      -- insert
        and t.tgtype & 16 = 16    -- update
        and t.tgfoid = 'public.check_tenant_fk()'::regprocedure
   )
   select coalesce(array_agg(f.nombre order by f.nombre), '{}')
     from fk f
    where not exists (
      select 1 from trg t
       where t.tgrelid = f.conrelid
         and f.col is not null
         and f.ref = 'id'
         and f.conkey[1] = any (t.cols)
         and (select a.attnum from pg_attribute a
               where a.attrelid = f.conrelid and a.attname = 'account_id') = any (t.cols)
         and exists (select 1 from generate_series(1, t.tgnargs / 2) i
                      where t.args[2 * i - 1] = f.col and t.args[2 * i] = f.madre))),
  '{}'::text[],
  'Toda FK entre tablas de negocio pasa por tenant_fk (si falla: añadirla al trigger de su tabla)'
);

-- 2. Y al revés: cada par (columna, madre) de un tenant_fk es una FK de verdad. Uno que
--    sobrara no rompería nada, pero diría que algo está protegido sin que lo esté.
select is(
  (select coalesce(array_agg(sobra.nombre order by sobra.nombre), '{}')
     from (select h.relname || '.' || x.args[2 * i - 1] || ' → ' || x.args[2 * i] as nombre
             from (select t.tgrelid, t.tgnargs,
                          string_to_array(encode(t.tgargs, 'escape'), '\000') as args
                     from pg_trigger t
                    where t.tgname = 'tenant_fk' and not t.tgisinternal) x
             join pg_class h on h.oid = x.tgrelid
             cross join generate_series(1, x.tgnargs / 2) i
            where not exists (
              select 1
                from pg_constraint con
                join pg_attribute ha on ha.attrelid = con.conrelid and ha.attnum = con.conkey[1]
               where con.contype = 'f'
                 and con.conrelid = x.tgrelid
                 and cardinality(con.conkey) = 1
                 and ha.attname = x.args[2 * i - 1]
                 and con.confrelid = to_regclass('public.' || quote_ident(x.args[2 * i])))
          ) sobra),
  '{}'::text[],
  'Cada par de un tenant_fk corresponde a una FK que existe'
);

-- 3. Toda tabla madre de negocio (salvo profiles) tiene tenant_fk_parent al cambiar el
--    account_id
select is(
  (with tenant as (
     select c.oid
       from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        and exists (select 1 from pg_attribute a
                     where a.attrelid = c.oid and a.attname = 'account_id' and not a.attisdropped)
   )
   select coalesce(array_agg(distinct m.relname::text order by m.relname::text), '{}')
     from pg_constraint con
     join pg_class m on m.oid = con.confrelid
    where con.contype = 'f'
      and con.conrelid in (select oid from tenant)
      and con.confrelid in (select oid from tenant)
      and m.relname not in ('accounts', 'profiles')
      and not exists (
        select 1 from pg_trigger t
         where t.tgrelid = con.confrelid
           and t.tgname = 'tenant_fk_parent' and not t.tgisinternal and t.tgenabled = 'O'
           and t.tgconstraint <> 0 and t.tgdeferrable
           and t.tgtype & 1 = 1 and t.tgtype & 66 = 0 and t.tgtype & 16 = 16
           and t.tgfoid = 'public.check_tenant_fk_parent()'::regprocedure
           and (select a.attnum from pg_attribute a
                 where a.attrelid = con.confrelid and a.attname = 'account_id')
               = any (t.tgattr::int2[]))),
  '{}'::text[],
  'Toda tabla madre de negocio tiene tenant_fk_parent'
);

-- 4. Las dos funciones: security definer, search_path fijado y sin EXECUTE para la API
select ok(
  (select bool_and(p.prosecdef
                   and p.proconfig @> array['search_path=""']
                   and not has_function_privilege('anon', p.oid, 'execute')
                   and not has_function_privilege('authenticated', p.oid, 'execute'))
     from pg_proc p
    where p.oid in ('public.check_tenant_fk()'::regprocedure,
                    'public.check_tenant_fk_parent()'::regprocedure)),
  'check_tenant_fk y check_tenant_fk_parent: security definer, search_path fijo, sin EXECUTE');

-- Datos -------------------------------------------------------------------------------------

set local session_replication_role = 'replica';

insert into public.accounts (id, name, slug) values
  ('f6a00000-0000-0000-0000-000000000001', 'FK A', 'fka'),
  ('f6b00000-0000-0000-0000-000000000002', 'FK B', 'fkb');

insert into auth.users (id, email) values
  ('f6000000-0000-0000-0000-0000000000a1', 'admin@fka.test'),
  ('f6000000-0000-0000-0000-0000000000a2', 'ana@fka.test'),
  ('f6000000-0000-0000-0000-0000000000b1', 'admin@fkb.test'),
  ('f6000000-0000-0000-0000-0000000000c1', 'cliente1@fka.test'),
  ('f6000000-0000-0000-0000-0000000000d1', 'huerfano@fk.test');

insert into public.profiles (id, full_name, role, account_id, active) values
  ('f6000000-0000-0000-0000-0000000000a1', 'Admin A', 'admin', 'f6a00000-0000-0000-0000-000000000001', true),
  ('f6000000-0000-0000-0000-0000000000a2', 'Ana', 'coach', 'f6a00000-0000-0000-0000-000000000001', true),
  ('f6000000-0000-0000-0000-0000000000b1', 'Admin B', 'admin', 'f6b00000-0000-0000-0000-000000000002', true),
  ('f6000000-0000-0000-0000-0000000000d1', 'Sin negocio', 'coach', null, true);

insert into public.plans (id, account_id, name) values
  ('f6100000-0000-0000-0000-00000000000a', 'f6a00000-0000-0000-0000-000000000001', 'Plan A'),
  ('f6100000-0000-0000-0000-0000000000a2', 'f6a00000-0000-0000-0000-000000000001', 'Plan A2'),
  ('f6100000-0000-0000-0000-00000000000b', 'f6b00000-0000-0000-0000-000000000002', 'Plan B');
insert into public.plan_payment_options (id, account_id, plan_id, label, total) values
  ('f6110000-0000-0000-0000-0000000000a2', 'f6a00000-0000-0000-0000-000000000001',
   'f6100000-0000-0000-0000-0000000000a2', 'Pago único', 100);

insert into public.leads (id, account_id, full_name) values
  ('f6200000-0000-0000-0000-00000000000a', 'f6a00000-0000-0000-0000-000000000001', 'Lead A'),
  ('f6200000-0000-0000-0000-00000000000b', 'f6b00000-0000-0000-0000-000000000002', 'Lead B');

insert into public.programs (id, account_id, name, weeks) values
  ('f6300000-0000-0000-0000-00000000000a', 'f6a00000-0000-0000-0000-000000000001', 'Programa A', 1),
  ('f6300000-0000-0000-0000-00000000000b', 'f6b00000-0000-0000-0000-000000000002', 'Programa B', 1);

insert into public.recipes (id, account_id, name) values
  ('f6400000-0000-0000-0000-00000000000a', 'f6a00000-0000-0000-0000-000000000001', 'Receta A'),
  ('f6400000-0000-0000-0000-00000000000b', 'f6b00000-0000-0000-0000-000000000002', 'Receta B');
insert into public.foods (id, account_id, name) overriding system value values
  (916001, 'f6a00000-0000-0000-0000-000000000001', 'Alimento A'),
  (916002, 'f6b00000-0000-0000-0000-000000000002', 'Alimento B'),
  (916003, null, 'Alimento global');
insert into public.exercises (id, account_id, name) overriding system value values
  (916001, 'f6a00000-0000-0000-0000-000000000001', 'Ejercicio A'),
  (916002, 'f6b00000-0000-0000-0000-000000000002', 'Ejercicio B'),
  (916003, null, 'Ejercicio global');

insert into public.clients (id, account_id, full_name, email, user_id, coach_id, status) values
  ('f6e00000-0000-0000-0000-000000000001', 'f6a00000-0000-0000-0000-000000000001',
   'Cliente 1', 'cliente1@fka.test', 'f6000000-0000-0000-0000-0000000000c1',
   'f6000000-0000-0000-0000-0000000000a1', 'activo'),
  -- C2: ficha antigua de A con el coach de B (como las 6 filas de producción)
  ('f6e00000-0000-0000-0000-000000000002', 'f6a00000-0000-0000-0000-000000000001',
   'Cliente 2', 'cliente2@fka.test', null, 'f6000000-0000-0000-0000-0000000000b1', 'activo'),
  ('f6e00000-0000-0000-0000-00000000000b', 'f6b00000-0000-0000-0000-000000000002',
   'Cliente B', 'clienteb@fkb.test', null, 'f6000000-0000-0000-0000-0000000000b1', 'activo');

insert into public.client_sessions (id, account_id, client_id, date, title) values
  ('f6500000-0000-0000-0000-000000000001', 'f6a00000-0000-0000-0000-000000000001',
   'f6e00000-0000-0000-0000-000000000001', current_date, 'Sesión 1');

insert into public.chat_threads (id, account_id, kind, client_id) values
  ('f6600000-0000-0000-0000-00000000000a', 'f6a00000-0000-0000-0000-000000000001',
   'directo', 'f6e00000-0000-0000-0000-000000000001'),
  ('f6600000-0000-0000-0000-00000000000b', 'f6b00000-0000-0000-0000-000000000002',
   'directo', 'f6e00000-0000-0000-0000-00000000000b');
insert into public.chat_reads (account_id, thread_id, user_id) values
  ('f6a00000-0000-0000-0000-000000000001', 'f6600000-0000-0000-0000-00000000000a',
   'f6000000-0000-0000-0000-0000000000c1');

set local session_replication_role = 'origin';

-- Admin de A, por la API ------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"f6000000-0000-0000-0000-0000000000a1","account_id":"f6a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 5-6. clients.plan_id (la policy de admin solo mira el rol)
select throws_ok($$
  update public.clients set plan_id = 'f6100000-0000-0000-0000-00000000000b'
   where id = 'f6e00000-0000-0000-0000-000000000001'
$$, '23503', 'clients.plan_id apunta a una fila de plans de otro negocio',
  'admin de A: NO pone a un cliente suyo un plan de B');
select lives_ok($$
  update public.clients set plan_id = 'f6100000-0000-0000-0000-00000000000a'
   where id = 'f6e00000-0000-0000-0000-000000000001'
$$, 'admin de A: sí le pone un plan de A');

-- 7-8. clients.coach_id → profiles
select throws_ok($$
  update public.clients set coach_id = 'f6000000-0000-0000-0000-0000000000b1'
   where id = 'f6e00000-0000-0000-0000-000000000001'
$$, '23503', 'clients.coach_id apunta a una fila de profiles de otro negocio',
  'admin de A: NO le asigna un coach de B');
select lives_ok($$
  update public.clients set coach_id = 'f6000000-0000-0000-0000-0000000000a2'
   where id = 'f6e00000-0000-0000-0000-000000000001'
$$, 'admin de A: sí le asigna a Ana');

-- 9-10. appointments.lead_id
select throws_ok($$
  insert into public.appointments (lead_id, closer_id, starts_at)
  values ('f6200000-0000-0000-0000-00000000000b', 'f6000000-0000-0000-0000-0000000000a1',
          now() + interval '1 day')
$$, '23503', 'appointments.lead_id apunta a una fila de leads de otro negocio',
  'admin de A: NO da una cita a un lead de B');
select lives_ok($$
  insert into public.appointments (lead_id, closer_id, starts_at)
  values ('f6200000-0000-0000-0000-00000000000a', 'f6000000-0000-0000-0000-0000000000a1',
          now() + interval '1 day')
$$, 'admin de A: sí a un lead de A');

-- 11. chat_threads.program_id (un hilo de grupo solo pedía rol)
select throws_ok($$
  insert into public.chat_threads (kind, program_id)
  values ('grupo', 'f6300000-0000-0000-0000-00000000000b')
$$, '23503', 'chat_threads.program_id apunta a una fila de programs de otro negocio',
  'admin de A: NO abre el hilo de grupo de un programa de B');

-- 12. notifications.user_id: cualquier staff podía avisar a alguien de otro negocio
select throws_ok($$
  insert into public.notifications (user_id, title)
  values ('f6000000-0000-0000-0000-0000000000b1', 'Hola')
$$, '23503', 'notifications.user_id apunta a una fila de profiles de otro negocio',
  'admin de A: NO crea un aviso para el admin de B');

-- 13-15. catálogo: foods privado de B no; global y propio sí. Y la receta, de A.
select throws_ok($$
  insert into public.recipe_ingredients (recipe_id, food_id, grams)
  values ('f6400000-0000-0000-0000-00000000000a', 916002, 100)
$$, '23503', 'recipe_ingredients.food_id apunta a una fila de foods de otro negocio',
  'admin de A: NO usa un alimento privado de B');
select lives_ok($$
  insert into public.recipe_ingredients (recipe_id, food_id, grams)
  values ('f6400000-0000-0000-0000-00000000000a', 916003, 100),
         ('f6400000-0000-0000-0000-00000000000a', 916001, 50)
$$, 'admin de A: sí usa uno global y uno suyo');
select throws_ok($$
  insert into public.recipe_ingredients (recipe_id, food_id, grams)
  values ('f6400000-0000-0000-0000-00000000000b', 916003, 100)
$$, '23503', 'recipe_ingredients.recipe_id apunta a una fila de recipes de otro negocio',
  'admin de A: NO añade ingredientes a una receta de B');

-- 16-18. C2, la ficha antigua con coach de B: se edita en lo demás, incluso si el PATCH
--        manda el coach sin cambiarlo, y se le puede poner un coach de A
select lives_ok($$
  update public.clients set phone = '600000001'
   where id = 'f6e00000-0000-0000-0000-000000000002'
$$, 'ficha antigua: se edita una columna que no es FK');
select lives_ok($$
  update public.clients set phone = '600000002',
                            coach_id = 'f6000000-0000-0000-0000-0000000000b1'
   where id = 'f6e00000-0000-0000-0000-000000000002'
$$, 'ficha antigua: y con el mismo coach (sin cambiarlo) en el SET');
select lives_ok($$
  update public.clients set coach_id = 'f6000000-0000-0000-0000-0000000000a2'
   where id = 'f6e00000-0000-0000-0000-000000000002'
$$, 'ficha antigua: se le pone un coach de A');

-- Ana, coach de A -----------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"f6000000-0000-0000-0000-0000000000a2","account_id":"f6a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 19-20. group_sessions.program_id (coach y admin crean; solo miraba el rol)
select throws_ok($$
  insert into public.group_sessions (title, coach_id, starts_at, program_id)
  values ('Clase', 'f6000000-0000-0000-0000-0000000000a2', now() + interval '2 days',
          'f6300000-0000-0000-0000-00000000000b')
$$, '23503', 'group_sessions.program_id apunta a una fila de programs de otro negocio',
  'Ana: NO cuelga una clase de un programa de B');
select lives_ok($$
  insert into public.group_sessions (title, coach_id, starts_at, program_id)
  values ('Clase', 'f6000000-0000-0000-0000-0000000000a2', now() + interval '2 days',
          'f6300000-0000-0000-0000-00000000000a')
$$, 'Ana: sí de un programa de A');

-- Cliente C1, por donde escribe la app Flutter -------------------------------------------------
set local request.jwt.claims to
  '{"sub":"f6000000-0000-0000-0000-0000000000c1","account_id":"f6a00000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 21-22. set_logs.exercise_id: la policy no miraba el ejercicio
select throws_ok($$
  insert into public.set_logs (client_id, session_id, exercise_id, set_no)
  values ('f6e00000-0000-0000-0000-000000000001', 'f6500000-0000-0000-0000-000000000001',
          916002, 1)
$$, '23503', 'set_logs.exercise_id apunta a una fila de exercises de otro negocio',
  'cliente: NO registra una serie con un ejercicio privado de B');
select lives_ok($$
  insert into public.set_logs (client_id, session_id, exercise_id, set_no)
  values ('f6e00000-0000-0000-0000-000000000001', 'f6500000-0000-0000-0000-000000000001',
          916003, 1),
         ('f6e00000-0000-0000-0000-000000000001', 'f6500000-0000-0000-0000-000000000001',
          916001, 2)
$$, 'cliente: sí con uno global y con uno de su negocio');

-- 23-24. chat_reads.thread_id: el UPDATE solo miraba user_id
select throws_ok($$
  update public.chat_reads set thread_id = 'f6600000-0000-0000-0000-00000000000b'
   where thread_id = 'f6600000-0000-0000-0000-00000000000a'
     and user_id = 'f6000000-0000-0000-0000-0000000000c1'
$$, '23503', 'chat_reads.thread_id apunta a una fila de chat_threads de otro negocio',
  'cliente: NO mueve su marca de leído a un hilo de B');
-- el upsert de la app (chat_repo.dart) reescribe thread_id con el mismo valor
select lives_ok($$
  insert into public.chat_reads (thread_id, user_id, last_read_at)
  values ('f6600000-0000-0000-0000-00000000000a', 'f6000000-0000-0000-0000-0000000000c1', now())
  on conflict (thread_id, user_id)
  do update set thread_id = excluded.thread_id, last_read_at = excluded.last_read_at
$$, 'cliente: el upsert de la app sigue funcionando');

-- Service role, sin RLS ---------------------------------------------------------------------------
reset role;
set local request.jwt.claims to '{"role":"service_role"}';
set local role service_role;

-- 25-27. payments: también con service role (webhooks, crons). Y al cambiar el negocio de
--        la hija se vuelven a mirar sus FK.
select throws_ok($$
  insert into public.payments (account_id, client_id, amount, program)
  values ('f6a00000-0000-0000-0000-000000000001', 'f6e00000-0000-0000-0000-00000000000b',
          100, 'Programa')
$$, '23503', 'payments.client_id apunta a una fila de clients de otro negocio',
  'service role: NO registra en A un pago de un cliente de B');
select lives_ok($$
  insert into public.payments (id, account_id, client_id, amount, program)
  values ('f6700000-0000-0000-0000-000000000001', 'f6a00000-0000-0000-0000-000000000001',
          'f6e00000-0000-0000-0000-000000000001', 100, 'Programa')
$$, 'service role: sí el de un cliente de A');
select throws_ok($$
  update public.payments set account_id = 'f6b00000-0000-0000-0000-000000000002'
   where id = 'f6700000-0000-0000-0000-000000000001'
$$, '23503', 'payments.client_id apunta a una fila de clients de otro negocio',
  'service role: NO pasa a B un pago que apunta a un cliente de A');

-- Dueño de las tablas: el camino de una RPC security definer ---------------------------------------
reset role;

-- 28. ni el dueño de las tablas (no es RLS)
select throws_ok($$
  insert into public.tasks (account_id, title, assignee_id)
  values ('f6a00000-0000-0000-0000-000000000001', 'Tarea',
          'f6000000-0000-0000-0000-0000000000b1')
$$, '23503', 'tasks.assignee_id apunta a una fila de profiles de otro negocio',
  'dueño de las tablas: NO asigna en A una tarea al admin de B');

-- 29. un perfil sin negocio tampoco vale (en profiles, NULL no es «global»)
select throws_ok($$
  insert into public.tasks (account_id, title, assignee_id)
  values ('f6a00000-0000-0000-0000-000000000001', 'Tarea',
          'f6000000-0000-0000-0000-0000000000d1')
$$, '23503', 'tasks.assignee_id apunta a una fila de profiles de otro negocio',
  'ni a un perfil sin negocio');

-- 30-31. la madre: PA no puede irse a B con C1 (de A) apuntándole; PA2 con su opción de
--        pago, en diferido y juntas, sí
select throws_ok($$
  update public.plans set account_id = 'f6b00000-0000-0000-0000-000000000002'
   where id = 'f6100000-0000-0000-0000-00000000000a'
$$, '23503', 'plans no puede cambiar de negocio: clients.plan_id de otro negocio apunta a esta fila',
  'un plan de A con clientes no se pasa a B');

set constraints all deferred;
update public.plans set account_id = 'f6b00000-0000-0000-0000-000000000002'
 where id = 'f6100000-0000-0000-0000-0000000000a2';
update public.plan_payment_options set account_id = 'f6b00000-0000-0000-0000-000000000002'
 where plan_id = 'f6100000-0000-0000-0000-0000000000a2';
select lives_ok('set constraints all immediate',
  'un plan y su opción de pago se pasan juntos a B, en diferido');

-- 32. sin diferir, devolver el plan solo a A no entra: su opción de pago ya está en B
select throws_ok($$
  update public.plans set account_id = 'f6a00000-0000-0000-0000-000000000001'
   where id = 'f6100000-0000-0000-0000-0000000000a2'
$$, '23503',
  'plans no puede cambiar de negocio: plan_payment_options.plan_id de otro negocio apunta a esta fila',
  'sin diferir, la madre sola no cambia de negocio');

-- 33-34. catálogo: el ejercicio propio de A que ya se usa no se pasa a B; a global, sí
select throws_ok($$
  update public.exercises set account_id = 'f6b00000-0000-0000-0000-000000000002' where id = 916001
$$, '23503', 'exercises no puede cambiar de negocio: set_logs.exercise_id de otro negocio apunta a esta fila',
  'un ejercicio de A en uso no se pasa a B');
select lives_ok($$
  update public.exercises set account_id = null where id = 916001
$$, 'pero sí se puede hacer global');

-- 35-36. profiles no tiene tenant_fk_parent: mover a Ana de negocio deja su historial en A
--        (es el cliente C1 y C2), pero desde ahí ya no se le puede asignar nada en A
select lives_ok($$
  update public.profiles set account_id = 'f6b00000-0000-0000-0000-000000000002'
   where id = 'f6000000-0000-0000-0000-0000000000a2'
$$, 'un perfil con historial sí cambia de negocio');
select throws_ok($$
  insert into public.tasks (account_id, title, assignee_id)
  values ('f6a00000-0000-0000-0000-000000000001', 'Tarea',
          'f6000000-0000-0000-0000-0000000000a2')
$$, '23503', 'tasks.assignee_id apunta a una fila de profiles de otro negocio',
  'y después ya no se le asigna nada en A');

-- Lo que quedó escrito ----------------------------------------------------------------------------

-- 37-39.
select is(
  (select plan_id from public.clients where id = 'f6e00000-0000-0000-0000-000000000001'),
  'f6100000-0000-0000-0000-00000000000a'::uuid, 'C1 tiene el plan de A');
select is(
  (select count(*)::int from public.set_logs
    where client_id = 'f6e00000-0000-0000-0000-000000000001'),
  2, 'C1 tiene sus dos series (global y propia), ninguna con el ejercicio de B');
select is(
  (select count(*)::int from public.recipe_ingredients
    where recipe_id = 'f6400000-0000-0000-0000-00000000000a'),
  2, 'la receta de A tiene sus dos ingredientes, ninguno de B');

select * from finish();
rollback;
