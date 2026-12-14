-- Lógica de negocio en SQL — 20261213202806_logica_en_sql.sql (A6 y A8 de la auditoría)
--
-- Las cifras del panel se comprueban contra un cálculo hecho a mano sobre las fixtures
-- (abajo, junto a cada test), con más de 1000 pagos en una ficha: es justo el caso que
-- PostgREST cortaba sin avisar. Dos negocios: nada de B cuenta en A ni se copia a A.

begin;
select plan(45);

-- Estructura --------------------------------------------------------------------------

-- 1-3. Todas security invoker, con search_path vacío; ni PUBLIC ni anon las ejecutan
select is(
  (select count(*)::int
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('goal_progress', 'progress_pct', 'panel_kpis', 'duplicate_meal_plan',
                        'assign_coach', 'search_foods', 'food_categories')
      and not p.prosecdef
      and exists (select 1 from unnest(p.proconfig) c
                   where c in ('search_path=""', 'search_path='))),
  7, 'Las funciones nuevas son security invoker con search_path vacío');

select is(
  (select count(*)::int
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('goal_progress', 'progress_pct', 'panel_kpis', 'duplicate_meal_plan',
                        'assign_coach', 'search_foods', 'food_categories')
      and (has_function_privilege('anon', p.oid, 'execute')
           or p.proacl is null
           or exists (select 1 from aclexplode(p.proacl) a
                       where a.grantee = 0 and a.privilege_type = 'EXECUTE'))),
  0, 'Ni PUBLIC ni anon ejecutan las funciones nuevas');

select is(
  (select count(*)::int
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('goal_progress', 'progress_pct', 'panel_kpis', 'duplicate_meal_plan',
                        'assign_coach', 'search_foods', 'food_categories')
      and has_function_privilege('authenticated', p.oid, 'execute')),
  7, 'authenticated ejecuta las funciones nuevas');

-- 4-5. El semáforo usa la misma definición de progreso y conserva sus permisos
select ok(
  pg_get_functiondef('public.evaluate_client_risk()'::regprocedure)
    like '%public.goal_progress(%',
  'evaluate_client_risk calcula el progreso con goal_progress()');

select ok(
  not has_function_privilege('authenticated', 'public.evaluate_client_risk()', 'execute')
  and has_function_privilege('service_role', 'public.evaluate_client_risk()', 'execute'),
  'evaluate_client_risk sigue siendo solo de service_role');

-- Progreso de un objetivo --------------------------------------------------------------

-- 6-10
select is(public.goal_progress(100, 90, 80), 0.5, 'Bajar de 100 a 80 y estar en 90: la mitad');
select is(public.goal_progress(0, 12, 10), 1::numeric, 'Pasado el objetivo se queda en 1');
select is(public.goal_progress(70, 75, 60), 0::numeric, 'En dirección contraria se queda en 0');
select is(public.goal_progress(10, null, 20), null::numeric, 'Sin valor actual: null');
select is(public.goal_progress(50, 60, 50), null::numeric, 'Inicio igual al objetivo: null');

-- Fixtures ----------------------------------------------------------------------------
-- A = a1100000-…, B = a2200000-…
-- Coaches de A: Ana (c0a…), Bruno (c0b…), Carla (c0c…, sin fichas), Dario (c0d…).
-- Fichas de A (ce000000-…-0000000000NN):
--   01 Uno     Ana    activo    P1 completo; 1200 pagos de 1 € + 1 pendiente
--   02 Dos     Ana    pausado
--   03 Tres    Bruno  activo    P2 con la modalidad O1 (600 €); 2 pagos de 200
--   04 Cuatro  —      por_asignar
--   05 Cinco   Ana    activo    ARCHIVADA (no cuenta en nada)
--   06 Seis    Bruno  activo    precio acordado 0
--   07 Siete   —      activo    sin plan_id, program 'Legado' (P3 por nombre), fraccionado
--   08 Ocho    Ana    activo    P2 fraccionado sin modalidad (4 × 250); 2 pendientes
--   09 Nueve   Dario  pausado   40 check-ins, 23 renovados
-- Ficha de B: Cliente B (Elena), P-B 5000 €.
set local session_replication_role = 'replica';

insert into public.accounts (id, name, slug) values
  ('a1100000-0000-0000-0000-000000000001', 'Lógica A', 'logicaa'),
  ('a2200000-0000-0000-0000-000000000002', 'Lógica B', 'logicab');

insert into auth.users (id, email) values
  ('ad000000-0000-0000-0000-00000000000a', 'admina@logica.test'),
  ('c0a00000-0000-0000-0000-00000000000a', 'ana@logica.test'),
  ('c0b00000-0000-0000-0000-00000000000b', 'bruno@logica.test'),
  ('c0c00000-0000-0000-0000-00000000000c', 'carla@logica.test'),
  ('c0d00000-0000-0000-0000-00000000000d', 'dario@logica.test'),
  ('ad000000-0000-0000-0000-00000000000b', 'adminb@logica.test'),
  ('c0e00000-0000-0000-0000-00000000000e', 'elena@logica.test');

insert into public.profiles (id, full_name, role, account_id) values
  ('ad000000-0000-0000-0000-00000000000a', 'Admin A', 'admin', 'a1100000-0000-0000-0000-000000000001'),
  ('c0a00000-0000-0000-0000-00000000000a', 'Ana', 'coach', 'a1100000-0000-0000-0000-000000000001'),
  ('c0b00000-0000-0000-0000-00000000000b', 'Bruno', 'coach', 'a1100000-0000-0000-0000-000000000001'),
  ('c0c00000-0000-0000-0000-00000000000c', 'Carla', 'coach', 'a1100000-0000-0000-0000-000000000001'),
  ('c0d00000-0000-0000-0000-00000000000d', 'Dario', 'coach', 'a1100000-0000-0000-0000-000000000001'),
  ('ad000000-0000-0000-0000-00000000000b', 'Admin B', 'admin', 'a2200000-0000-0000-0000-000000000002'),
  ('c0e00000-0000-0000-0000-00000000000e', 'Elena', 'coach', 'a2200000-0000-0000-0000-000000000002');

insert into public.plans (id, account_id, name, price, offer_price, installments, installment_amount, months, created_at) values
  ('fa100000-0000-0000-0000-000000000001', 'a1100000-0000-0000-0000-000000000001', 'Programa Uno', 1500, null, null, null, 4, now() - interval '3 days'),
  ('fa200000-0000-0000-0000-000000000002', 'a1100000-0000-0000-0000-000000000001', 'Programa Dos', 900, null, 4, 250, 4, now() - interval '3 days'),
  ('fa300000-0000-0000-0000-000000000003', 'a1100000-0000-0000-0000-000000000001', 'Legado', 500, 450, null, null, 3, now() - interval '2 days'),
  -- mismo nombre en B, y más antiguo: si se colase en la búsqueda por nombre, ganaría
  ('fb300000-0000-0000-0000-000000000003', 'a2200000-0000-0000-0000-000000000002', 'Legado', 1, null, null, null, 1, now() - interval '9 days'),
  ('fb100000-0000-0000-0000-000000000001', 'a2200000-0000-0000-0000-000000000002', 'Programa B', 5000, null, null, null, 4, now() - interval '3 days');

insert into public.plan_payment_options (id, account_id, plan_id, label, total, installments, installment_amount) values
  ('f0100000-0000-0000-0000-000000000001', 'a1100000-0000-0000-0000-000000000001',
   'fa200000-0000-0000-0000-000000000002', '3 plazos', 600, 3, 200);

insert into public.clients
  (id, account_id, full_name, email, coach_id, status, plan_id, program, payment_mode,
   payment_option_id, agreed_price, archived_at, period_start, period_end) values
  ('ce000000-0000-0000-0000-000000000001', 'a1100000-0000-0000-0000-000000000001', 'Cliente Uno', 'uno@logica.test',
   'c0a00000-0000-0000-0000-00000000000a', 'activo', 'fa100000-0000-0000-0000-000000000001', 'Programa Uno', 'completo',
   null, null, null, current_date - 50, current_date + 50),
  ('ce000000-0000-0000-0000-000000000002', 'a1100000-0000-0000-0000-000000000001', 'Cliente Dos', 'dos@logica.test',
   'c0a00000-0000-0000-0000-00000000000a', 'pausado', null, '', null, null, null, null, null, null),
  ('ce000000-0000-0000-0000-000000000003', 'a1100000-0000-0000-0000-000000000001', 'Cliente Tres', 'tres@logica.test',
   'c0b00000-0000-0000-0000-00000000000b', 'activo', 'fa200000-0000-0000-0000-000000000002', 'Programa Dos', 'fraccionado',
   'f0100000-0000-0000-0000-000000000001', null, null, null, null),
  ('ce000000-0000-0000-0000-000000000004', 'a1100000-0000-0000-0000-000000000001', 'Cliente Cuatro', 'cuatro@logica.test',
   null, 'por_asignar', null, '', null, null, null, null, null, null),
  ('ce000000-0000-0000-0000-000000000005', 'a1100000-0000-0000-0000-000000000001', 'Cliente Cinco', 'cinco@logica.test',
   'c0a00000-0000-0000-0000-00000000000a', 'activo', 'fa100000-0000-0000-0000-000000000001', 'Programa Uno', 'completo',
   null, null, now(), null, null),
  ('ce000000-0000-0000-0000-000000000006', 'a1100000-0000-0000-0000-000000000001', 'Cliente Seis', 'seis@logica.test',
   'c0b00000-0000-0000-0000-00000000000b', 'activo', 'fa100000-0000-0000-0000-000000000001', 'Programa Uno', 'completo',
   null, 0, null, current_date - 50, current_date + 50),
  ('ce000000-0000-0000-0000-000000000007', 'a1100000-0000-0000-0000-000000000001', 'Cliente Siete', 'siete@logica.test',
   null, 'activo', null, 'Legado', 'fraccionado', null, null, null, null, null),
  ('ce000000-0000-0000-0000-000000000008', 'a1100000-0000-0000-0000-000000000001', 'Cliente Ocho', 'ocho@logica.test',
   'c0a00000-0000-0000-0000-00000000000a', 'activo', 'fa200000-0000-0000-0000-000000000002', 'Programa Dos', 'fraccionado',
   null, null, null, null, null),
  ('ce000000-0000-0000-0000-000000000009', 'a1100000-0000-0000-0000-000000000001', 'Cliente Nueve', 'nueve@logica.test',
   'c0d00000-0000-0000-0000-00000000000d', 'pausado', null, '', null, null, null, null, null, null),
  ('ce000000-0000-0000-0000-0000000000b1', 'a2200000-0000-0000-0000-000000000002', 'Cliente B', 'b@logica.test',
   'c0e00000-0000-0000-0000-00000000000e', 'activo', 'fb100000-0000-0000-0000-000000000001', 'Programa B', 'completo',
   null, null, null, null, null);

-- Pagos. Uno: 1200 de 1 € (más que max_rows) → pagado 1200 de 1500 → pendiente 300.
insert into public.payments (account_id, client_id, program, amount, status, plan_id, payment_mode, created_at)
select 'a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000001', 'Programa Uno',
       1, 'pagado', 'fa100000-0000-0000-0000-000000000001', 'completo', now() - make_interval(mins => n)
  from generate_series(1, 1200) n;

insert into public.payments (account_id, client_id, program, amount, status, plan_id, payment_mode, created_at) values
  -- Uno: link pendiente
  ('a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000001', 'Programa Uno',
   1500, 'pendiente', 'fa100000-0000-0000-0000-000000000001', 'completo', '2026-11-20 10:00+00'),
  -- un pago de B colgado de la ficha Uno de A: no puede contar
  ('a2200000-0000-0000-0000-000000000002', 'ce000000-0000-0000-0000-000000000001', 'Programa Uno',
   5000, 'pagado', 'fa100000-0000-0000-0000-000000000001', 'completo', now()),
  -- Tres: 2 × 200 de su modalidad de 600 → pendiente 200
  ('a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000003', 'Programa Dos',
   200, 'pagado', 'fa200000-0000-0000-0000-000000000002', 'fraccionado', now()),
  ('a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000003', 'Programa Dos',
   200, 'pagado', 'fa200000-0000-0000-0000-000000000002', 'fraccionado', now()),
  -- Siete: 100 del programa (450 de oferta) y 999 sin programa, que no cuenta → 350
  ('a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000007', 'Legado',
   100, 'pagado', 'fa300000-0000-0000-0000-000000000003', 'completo', now()),
  ('a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000007', 'Otro',
   999, 'pagado', null, 'completo', now()),
  -- Ocho: dos links pendientes, nada pagado de 4 × 250 → 1000
  ('a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000008', 'Programa Dos',
   250, 'pendiente', 'fa200000-0000-0000-0000-000000000002', 'fraccionado', '2026-10-01 09:00+00'),
  ('a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000008', 'Programa Dos',
   250, 'pendiente', 'fa200000-0000-0000-0000-000000000002', 'fraccionado', '2026-11-01 09:00+00');

-- Check-ins (renewed, rating, coach_rating)
insert into public.client_checkins (account_id, client_id, checkpoint_id, renewed, rating, coach_rating) values
  ('a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000001', gen_random_uuid(), true, 8, 9),
  ('a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000001', gen_random_uuid(), null, 7, null),
  ('a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000002', gen_random_uuid(), false, 6, 7),
  ('a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000003', gen_random_uuid(), true, 10, 10),
  ('a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000004', gen_random_uuid(), false, null, 4),
  ('a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000005', gen_random_uuid(), true, 1, 1),
  ('a2200000-0000-0000-0000-000000000002', 'ce000000-0000-0000-0000-0000000000b1', gen_random_uuid(), false, 1, 1);
-- Nueve: 23 renovados de 40. 57,5 % exacto, pero la web enseñaba 57 (coma flotante)
insert into public.client_checkins (account_id, client_id, checkpoint_id, renewed)
select 'a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000009',
       gen_random_uuid(), n <= 23
  from generate_series(1, 40) n;

-- Objetivos (start → target, current). Los de Uno y Seis, con fecha para el semáforo.
insert into public.client_goals (id, account_id, client_id, name, start_value, target_value, current_value, created_at) values
  ('90000000-0000-0000-0000-000000000011', 'a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000001', 'Peso', 100, 80, 90, now() - interval '60 days'),  -- 50 %
  ('90000000-0000-0000-0000-000000000012', 'a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000001', 'Dominadas', 10, 20, null, now()),               -- null
  ('90000000-0000-0000-0000-000000000021', 'a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000002', 'Peso', 0, 10, 10, now()),                     -- pausado
  ('90000000-0000-0000-0000-000000000031', 'a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000003', 'Km', 0, 10, 12, now()),                       -- 100 %
  ('90000000-0000-0000-0000-000000000032', 'a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000003', 'Igual', 50, 50, 60, now()),                   -- null
  ('90000000-0000-0000-0000-000000000051', 'a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000005', 'Peso', 0, 10, 5, now()),                      -- archivada
  ('90000000-0000-0000-0000-000000000061', 'a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000006', 'Cintura', 70, 60, 75, now() - interval '60 days'), -- 0 %
  ('90000000-0000-0000-0000-000000000071', 'a1100000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000007', 'Km', 0, 8, 1, now()),                         -- 12,5 → 13 %
  ('90000000-0000-0000-0000-0000000000b1', 'a2200000-0000-0000-0000-000000000002', 'ce000000-0000-0000-0000-0000000000b1', 'Peso', 0, 10, 10, now());                    -- B: 100 %

-- Nutrición: una plantilla de A (3 días, uno sin comidas) y un plan de B
insert into public.recipes (id, account_id, name) values
  ('e0000000-0000-0000-0000-0000000000a1', 'a1100000-0000-0000-0000-000000000001', 'Receta A');

insert into public.meal_plans (id, account_id, client_id, name, notes, target_kcal, target_protein_g, target_carbs_g, target_fat_g, active) values
  ('d0000000-0000-0000-0000-0000000000a1', 'a1100000-0000-0000-0000-000000000001', null, 'Plantilla de prueba', 'notas', 1800, 120, 200, 60, false),
  ('d0000000-0000-0000-0000-0000000000b1', 'a2200000-0000-0000-0000-000000000002', null, 'Plan de B', '', null, null, null, null, true);

insert into public.meal_plan_days (id, account_id, plan_id, day_index, name) values
  ('d1000000-0000-0000-0000-0000000000a1', 'a1100000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-0000000000a1', 1, 'Lunes'),
  ('d1000000-0000-0000-0000-0000000000a2', 'a1100000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-0000000000a1', 2, 'Martes'),
  ('d1000000-0000-0000-0000-0000000000a3', 'a1100000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-0000000000a1', 3, 'Miércoles'),
  ('d1000000-0000-0000-0000-0000000000b1', 'a2200000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-0000000000b1', 1, 'Lunes');

insert into public.meals (id, account_id, day_id, slot, position, recipe_id, free_text, notes) values
  ('d2000000-0000-0000-0000-0000000000a1', 'a1100000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-0000000000a1', 'desayuno', 0, 'e0000000-0000-0000-0000-0000000000a1', '', 'sin prisa'),
  ('d2000000-0000-0000-0000-0000000000a2', 'a1100000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-0000000000a1', 'comida', 1, null, 'Ensalada', ''),
  ('d2000000-0000-0000-0000-0000000000a3', 'a1100000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-0000000000a2', 'cena', 0, 'e0000000-0000-0000-0000-0000000000a1', '', ''),
  ('d2000000-0000-0000-0000-0000000000b1', 'a2200000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-0000000000b1', 'cena', 0, null, 'Cena de B', '');

insert into public.meal_alternatives (account_id, meal_id, recipe_id, note, position) values
  ('a1100000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-0000000000a1', 'e0000000-0000-0000-0000-0000000000a1', 'sin lactosa', 0),
  ('a1100000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-0000000000a3', 'e0000000-0000-0000-0000-0000000000a1', 'otra', 1);

-- Alimentos: dos de la base, uno propio de A y uno propio de B
insert into public.foods (account_id, name, category, kcal, source) values
  (null, 'zzprueba pollo', 'zz-base', 100, 'seed'),
  (null, 'zzprueba arroz', 'zz-base', 350, 'seed'),
  ('a1100000-0000-0000-0000-000000000001', 'zzprueba pollo casero', 'zz-platos', 180, 'propio'),
  ('a2200000-0000-0000-0000-000000000002', 'zzprueba pollo de B', 'zz-privado', 180, 'propio');

set local session_replication_role = 'origin';

-- Para probar el «todo o nada»: con test.romper_alternativas = 'si', copiar una
-- alternativa falla. Es la ÚLTIMA escritura de duplicate_meal_plan().
create function public.test_romper_alternativas()
returns trigger
language plpgsql
as $$
begin
  if current_setting('test.romper_alternativas', true) = 'si' then
    raise exception 'alternativa rota';
  end if;
  return new;
end;
$$;
create trigger test_romper_alternativas
  before insert on public.meal_alternatives
  for each row execute function public.test_romper_alternativas();

-- Semáforo con la definición única ----------------------------------------------------

-- 11-13. Uno y Seis llevan la mitad del plan (50 de 100 días). Uno va al 50 % de su
-- objetivo → ratio 1; Seis va en contra → 0. El de Dominadas (sin valor) no cuenta.
select lives_ok($$ select public.evaluate_client_risk() $$,
  'El semáforo corre con goal_progress()');

select is(
  (select (health_detail -> 'metricas' ->> 'score')::numeric
     from public.client_internal where client_id = 'ce000000-0000-0000-0000-000000000001'),
  1::numeric, 'Semáforo: 50 % del objetivo a mitad de plan = lo esperado (1)');

select is(
  (select (health_detail -> 'metricas' ->> 'score')::numeric
     from public.client_internal where client_id = 'ce000000-0000-0000-0000-000000000006'),
  0::numeric, 'Semáforo: un objetivo que va en contra puntúa 0');

-- 14. El % entero que lee la ficha
select is(
  (select public.progress_pct(g) from public.client_goals g
    where g.id = '90000000-0000-0000-0000-000000000071'),
  13, 'progress_pct: 12,5 % se redondea a 13');

-- Panel: admin de A ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"ad000000-0000-0000-0000-00000000000a","account_id":"a1100000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 15. Fichas vivas de A: Uno, Dos, Tres, Cuatro, Seis, Siete, Ocho, Nueve (Cinco está
--   archivada; Cliente B es de otro negocio).
--   activos: Uno, Tres, Seis, Siete, Ocho = 5
--   renovación: con renewed informado Uno(sí), Dos(no), Tres(sí), Cuatro(no) y 40 de
--     Nueve (23 sí) → 25/44 = 56,8 % → 57
--   sat. programa: 8, 7, 6, 10 → 7,75 · sat. coach: 9, 7, 10, 4 → 7,5
--   resultados (objetivos de fichas activas): Uno 50, Tres 100, Seis 0, Siete 13 →
--     163/4 = 40,75 → 41
select is(
  public.panel_kpis() -> 'global',
  '{"activos": 5, "renov_pct": 57, "resultados": 41, "sat_programa": 7.75, "sat_coach": 7.5}'::jsonb,
  'Panel de A: KPIs globales calculados a mano');

-- 16. Por coach, por nombre, y «Sin coach asignado» al final
--   Ana (Uno, Dos, Ocho): 2 activos; renov 1/2 = 50; notas 8,7,6 → 7 y 9,7 → 8; obj. 50
--   Bruno (Tres, Seis): 2; renov 1/1 = 100; 10 y 10; objetivos 100 y 0 → 50
--   Carla: nada
--   Dario (Nueve, pausado): 0 activos; renov 23/40 → 57 (como Math.round en JS, no 58)
--   Sin coach (Cuatro, Siete): 1 activo; renov 0/1 = 0; programa sin nota; coach 4; obj. 13
--   Elena es coach de B: no sale.
select is(
  (select jsonb_agg(e - 'coach_id' order by n)
     from jsonb_array_elements(public.panel_kpis() -> 'per_coach') with ordinality as x(e, n)),
  '[{"name": "Ana", "activos": 2, "renov_pct": 50, "resultados": 50, "sat_programa": 7, "sat_coach": 8},
    {"name": "Bruno", "activos": 2, "renov_pct": 100, "resultados": 50, "sat_programa": 10, "sat_coach": 10},
    {"name": "Carla", "activos": 0, "renov_pct": null, "resultados": null, "sat_programa": null, "sat_coach": null},
    {"name": "Dario", "activos": 0, "renov_pct": 57, "resultados": null, "sat_programa": null, "sat_coach": null},
    {"name": "Sin coach asignado", "activos": 1, "renov_pct": 0, "resultados": 13, "sat_programa": null, "sat_coach": 4}]'::jsonb,
  'Panel de A: KPIs por coach calculados a mano');

-- 17. La fixture de verdad pasa de 1000 pagos
select ok(
  (select count(*) from public.payments
    where client_id = 'ce000000-0000-0000-0000-000000000001' and status = 'pagado') = 1200,
  'Cliente Uno tiene 1200 pagos visibles (más que max_rows)');

-- 18. Cobros pendientes, de más a menos
--   Ocho: 4 × 250 = 1000 − 0 · Siete: oferta 450 − 100 (el de 999 no es del programa)
--   Uno: 1500 − 1200 (el pago de B no cuenta) · Tres: modalidad 600 − 400
--   Seis acordó 0; Cinco está archivada; Dos, Cuatro y Nueve no están activos.
select is(
  (select jsonb_agg(jsonb_build_object(
            'name', e ->> 'name', 'program', e ->> 'program',
            'pending', (e ->> 'pending')::numeric) order by n)
     from jsonb_array_elements(public.panel_kpis() -> 'debtors') with ordinality as x(e, n)),
  '[{"name": "Cliente Ocho", "program": "Programa Dos", "pending": 1000},
    {"name": "Cliente Siete", "program": "Legado", "pending": 350},
    {"name": "Cliente Uno", "program": "Programa Uno", "pending": 300},
    {"name": "Cliente Tres", "program": "Programa Dos", "pending": 200}]'::jsonb,
  'Panel de A: cobros pendientes calculados a mano');

-- 19. Con 1200 pagos, el pendiente sale exacto
select is(
  (select (e ->> 'pending')::numeric
     from jsonb_array_elements(public.panel_kpis() -> 'debtors') e
    where e ->> 'name' = 'Cliente Uno'),
  300::numeric, 'Con 1200 pagos el pendiente de Uno es 1500 − 1200 = 300');

-- 20. Último link pendiente de cada uno
select is(
  (select array_agg((e ->> 'last_pending')::timestamptz order by n)
     from jsonb_array_elements(public.panel_kpis() -> 'debtors') with ordinality as x(e, n)),
  array['2026-11-01 09:00+00', null, '2026-11-20 10:00+00', null]::timestamptz[],
  'Panel de A: fecha del último link pendiente');

-- 21-23. El corte de la lista no cambia el contador; NULL es sin corte
select is((public.panel_kpis(2) -> 'debtors_total')::int, 4, 'debtors_total cuenta todos');
select is(jsonb_array_length(public.panel_kpis(2) -> 'debtors'), 2, 'p_debtors_limit corta la lista');
select is(jsonb_array_length(public.panel_kpis(null) -> 'debtors'), 4, 'p_debtors_limit NULL no corta');

-- Alimentos ------------------------------------------------------------------------------

-- 24-25
select is(
  array(select f.name from public.search_foods('ZZPRUEBA') f order by f.name),
  array['zzprueba arroz', 'zzprueba pollo', 'zzprueba pollo casero'],
  'search_foods: el nombre contiene el texto, sin mayúsculas; base y propios, nada de B');

select ok(
  'zz-base' = any (public.food_categories())
  and 'zz-platos' = any (public.food_categories())
  and not 'zz-privado' = any (public.food_categories())
  and not '' = any (public.food_categories()),
  'food_categories: base y propias, sin vacías ni las de otro negocio');

-- Panel: coach Ana ----------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"c0a00000-0000-0000-0000-00000000000a","account_id":"a1100000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 26-27. Sus fichas vivas (Uno, Dos, Ocho; Cinco está archivada): lo mismo que su fila
select is(
  public.panel_kpis() -> 'global',
  '{"activos": 2, "renov_pct": 50, "resultados": 50, "sat_programa": 7, "sat_coach": 8}'::jsonb,
  'Panel de un coach: solo sus fichas');

select is(
  public.panel_kpis() - 'global',
  '{"per_coach": [], "debtors": [], "debtors_total": 0}'::jsonb,
  'Un coach no recibe el desglose por coach ni los cobros');

-- Panel: admin de B ---------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"ad000000-0000-0000-0000-00000000000b","account_id":"a2200000-0000-0000-0000-000000000002","role":"authenticated"}';

-- 28-29
select is(
  public.panel_kpis() -> 'global',
  '{"activos": 1, "renov_pct": 0, "resultados": 100, "sat_programa": 1, "sat_coach": 1}'::jsonb,
  'Panel de B: solo lo de B');

select is(
  (select jsonb_agg(jsonb_build_object('name', e ->> 'name', 'pending', (e ->> 'pending')::numeric))
     from jsonb_array_elements(public.panel_kpis() -> 'debtors') e),
  '[{"name": "Cliente B", "pending": 5000}]'::jsonb,
  'Cobros de B: su ficha, sin los pagos ni las fichas de A');

-- Duplicar un plan: admin de A ----------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"ad000000-0000-0000-0000-00000000000a","account_id":"a1100000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 30-31
select isnt(
  public.duplicate_meal_plan('d0000000-0000-0000-0000-0000000000a1', 'Copia de prueba',
                             'ce000000-0000-0000-0000-000000000001'),
  null::uuid, 'duplicate_meal_plan devuelve el plan nuevo');

select results_eq(
  $$ select client_id, notes, target_kcal, target_protein_g, target_carbs_g, target_fat_g,
            active, account_id
       from public.meal_plans where name = 'Copia de prueba' $$,
  $$ values ('ce000000-0000-0000-0000-000000000001'::uuid, 'notas'::text, 1800, 120, 200, 60,
             true, 'a1100000-0000-0000-0000-000000000001'::uuid) $$,
  'La copia: cliente pedido, notas y macros del original, active por defecto, negocio de A');

-- 32-33. Otro negocio: ni se lee ni se copia
select throws_ok(
  $$ select public.duplicate_meal_plan('d0000000-0000-0000-0000-0000000000b1') $$,
  'P0002', 'Plan no encontrado', 'No se duplica el plan de otro negocio');

select is((select count(*)::int from public.meal_plans where name = 'Plan de B'), 0,
  'Y no aparece ninguna copia suya en A');

-- 34-35. Todo o nada: si falla la última escritura (alternativas), no queda nada
set local test.romper_alternativas = 'si';
select throws_ok(
  $$ select public.duplicate_meal_plan('d0000000-0000-0000-0000-0000000000a1', 'Copia rota') $$,
  'P0001', 'alternativa rota', 'Si falla copiar una alternativa, falla la copia entera');
set local test.romper_alternativas = 'no';

-- A ve la plantilla (3 días, 3 comidas, 2 alternativas) y la copia buena (lo mismo)
select ok(
  (select count(*) from public.meal_plans where name = 'Copia rota') = 0
  and (select count(*) from public.meal_plan_days) = 6
  and (select count(*) from public.meals) = 6
  and (select count(*) from public.meal_alternatives) = 4,
  'Tras el fallo no queda ni el plan ni sus días, comidas o alternativas');

-- Asignar coach ---------------------------------------------------------------------------

-- 36-37. Admin: con coach, una ficha por asignar pasa a activa
select lives_ok(
  $$ select public.assign_coach('ce000000-0000-0000-0000-000000000004',
                                'c0b00000-0000-0000-0000-00000000000b') $$,
  'El admin asigna coach');

select results_eq(
  $$ select coach_id, status::text from public.clients
      where id = 'ce000000-0000-0000-0000-000000000004' $$,
  $$ values ('c0b00000-0000-0000-0000-00000000000b'::uuid, 'activo') $$,
  'La ficha por asignar queda con su coach y activa');

-- 38. Quitar el coach no toca el estado
select lives_ok(
  $$ select public.assign_coach('ce000000-0000-0000-0000-000000000002', null) $$,
  'El admin quita el coach');

-- 39. Otro negocio
select throws_ok(
  $$ select public.assign_coach('ce000000-0000-0000-0000-0000000000b1',
                                'c0b00000-0000-0000-0000-00000000000b') $$,
  'P0002', 'Cliente no encontrado', 'No se asigna coach a una ficha de otro negocio');

-- 39b. Ni un coach de otro negocio a una ficha propia
select throws_ok(
  $$ select public.assign_coach('ce000000-0000-0000-0000-000000000002',
                                'c0e00000-0000-0000-0000-00000000000e') $$,
  '42501', 'El coach no es del equipo de este negocio',
  'No se asigna como coach a alguien de otro negocio');

-- Asignar coach: coach Ana --------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"c0a00000-0000-0000-0000-00000000000a","account_id":"a1100000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 40-41
select throws_ok(
  $$ select public.assign_coach('ce000000-0000-0000-0000-000000000003',
                                'c0a00000-0000-0000-0000-00000000000a') $$,
  'P0002', 'Cliente no encontrado', 'Un coach no toca las fichas de otro coach');

select throws_ok(
  $$ select public.assign_coach('ce000000-0000-0000-0000-000000000001',
                                'c0b00000-0000-0000-0000-00000000000b') $$,
  '42501', null, 'Un coach no puede pasar su ficha a otro (la RLS lo para)');

-- Comprobaciones sin RLS ------------------------------------------------------------------
reset role;

-- 42. La copia buena es igual que el original, comida a comida y alternativa a alternativa
select bag_eq(
  $$ select d.day_index, d.name as day_name, m.slot, m.position as meal_pos, m.recipe_id,
            m.free_text, m.notes, a.recipe_id as alt_recipe, a.note as alt_note,
            a.position as alt_pos
       from public.meal_plan_days d
       join public.meal_plans p on p.id = d.plan_id
       left join public.meals m on m.day_id = d.id
       left join public.meal_alternatives a on a.meal_id = m.id
      where p.name = 'Copia de prueba' $$,
  $$ select d.day_index, d.name as day_name, m.slot, m.position as meal_pos, m.recipe_id,
            m.free_text, m.notes, a.recipe_id as alt_recipe, a.note as alt_note,
            a.position as alt_pos
       from public.meal_plan_days d
       left join public.meals m on m.day_id = d.id
       left join public.meal_alternatives a on a.meal_id = m.id
      where d.plan_id = 'd0000000-0000-0000-0000-0000000000a1' $$,
  'La copia tiene los mismos días, comidas y alternativas que el original');

-- 43. Fichas tras las asignaciones: Dos sin coach y aún pausada; Uno, Tres y B intactas
select results_eq(
  $$ select id::text, coach_id::text, status::text from public.clients
      where id in ('ce000000-0000-0000-0000-000000000001', 'ce000000-0000-0000-0000-000000000002',
                   'ce000000-0000-0000-0000-000000000003', 'ce000000-0000-0000-0000-0000000000b1')
      order by id $$,
  $$ values ('ce000000-0000-0000-0000-000000000001', 'c0a00000-0000-0000-0000-00000000000a', 'activo'),
            ('ce000000-0000-0000-0000-000000000002', null, 'pausado'),
            ('ce000000-0000-0000-0000-000000000003', 'c0b00000-0000-0000-0000-00000000000b', 'activo'),
            ('ce000000-0000-0000-0000-0000000000b1', 'c0e00000-0000-0000-0000-00000000000e', 'activo') $$,
  'Quitar coach no cambia el estado, y los intentos rechazados no tocan nada');

-- 44. Un único aviso: el de la asignación buena, al coach y con el negocio de la ficha
select results_eq(
  $$ select user_id, body, link, account_id from public.notifications
      where title = 'Nuevo cliente asignado' $$,
  $$ values ('c0b00000-0000-0000-0000-00000000000b'::uuid, 'Cliente Cuatro'::text,
             '/clientes/ce000000-0000-0000-0000-000000000004'::text,
             'a1100000-0000-0000-0000-000000000001'::uuid) $$,
  'Un solo aviso «Nuevo cliente asignado»: ni al quitar coach ni en los intentos rechazados');

select * from finish();
rollback;
