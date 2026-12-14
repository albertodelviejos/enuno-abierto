-- Fase 3 paridad nutrición (NUT-01/03): planes nutricionales.
--
-- meal_plans: client_id null = plantilla de biblioteca; con client_id es el
-- plan asignado a ese cliente (asignar = copia profunda de la plantilla, así
-- editar el plan de un cliente nunca toca la plantilla). Objetivo de kcal y
-- macros por plan (= por cliente, que es quien tiene el plan asignado).
-- Estructura: plan -> días (1..n) -> comidas por franja -> receta principal
-- + alternativas (intolerancias/gustos) sin rehacer el plan.

create table public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete cascade,
  name text not null,
  notes text not null default '',
  target_kcal int check (target_kcal > 0),
  target_protein_g int check (target_protein_g >= 0),
  target_carbs_g int check (target_carbs_g >= 0),
  target_fat_g int check (target_fat_g >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index meal_plans_client on public.meal_plans (client_id);

create table public.meal_plan_days (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.meal_plans (id) on delete cascade,
  day_index int not null check (day_index between 1 and 31),
  name text not null default '',
  unique (plan_id, day_index)
);

create table public.meals (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references public.meal_plan_days (id) on delete cascade,
  slot text not null check (
    slot in ('desayuno', 'media_manana', 'comida', 'merienda', 'cena', 'snack')
  ),
  position int not null default 0,
  -- set null (no cascade): borrar una receta deja el hueco visible en el
  -- editor en vez de hacer desaparecer la comida del plan del cliente
  recipe_id uuid references public.recipes (id) on delete set null,
  free_text text not null default '',
  notes text not null default ''
);
create index meals_day on public.meals (day_id);

create table public.meal_alternatives (
  id bigint generated always as identity primary key,
  meal_id uuid not null references public.meals (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  note text not null default '',
  position int not null default 0
);
create index meal_alternatives_meal on public.meal_alternatives (meal_id);

-- Helpers security definer: evitan RLS recursivo al comprobar permisos de las
-- tablas hijas (día/comida/alternativa) subiendo hasta el plan.

create function public.can_manage_meal_plan(p_plan uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.meal_plans mp
    where mp.id = p_plan
      and (
        (mp.client_id is null and public.my_role() in ('admin', 'coach'))
        or public.can_manage_client(mp.client_id)
      )
  )
$$;

create function public.is_my_meal_plan(p_plan uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.meal_plans mp
    where mp.id = p_plan and mp.client_id = public.my_client_id()
  )
$$;

create function public.meal_plan_of_day(p_day uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select plan_id from public.meal_plan_days where id = p_day
$$;

create function public.meal_plan_of_meal(p_meal uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select d.plan_id
  from public.meals m
  join public.meal_plan_days d on d.id = m.day_id
  where m.id = p_meal
$$;

revoke execute on function public.can_manage_meal_plan(uuid) from anon;
revoke execute on function public.is_my_meal_plan(uuid) from anon;
revoke execute on function public.meal_plan_of_day(uuid) from anon;
revoke execute on function public.meal_plan_of_meal(uuid) from anon;

alter table public.meal_plans enable row level security;
alter table public.meal_plan_days enable row level security;
alter table public.meals enable row level security;
alter table public.meal_alternatives enable row level security;

create policy "meal_plans: coach de su cliente" on public.meal_plans
  for all to authenticated
  using (
    (client_id is null and public.my_role() in ('admin', 'coach'))
    or public.can_manage_client(client_id)
  )
  with check (
    (client_id is null and public.my_role() in ('admin', 'coach'))
    or public.can_manage_client(client_id)
  );
create policy "meal_plans: cliente ve los suyos" on public.meal_plans
  for select to authenticated using (client_id = public.my_client_id());

create policy "meal_plan_days: coach de su cliente" on public.meal_plan_days
  for all to authenticated
  using (public.can_manage_meal_plan(plan_id))
  with check (public.can_manage_meal_plan(plan_id));
create policy "meal_plan_days: cliente ve los suyos" on public.meal_plan_days
  for select to authenticated using (public.is_my_meal_plan(plan_id));

create policy "meals: coach de su cliente" on public.meals
  for all to authenticated
  using (public.can_manage_meal_plan(public.meal_plan_of_day(day_id)))
  with check (public.can_manage_meal_plan(public.meal_plan_of_day(day_id)));
create policy "meals: cliente ve las suyas" on public.meals
  for select to authenticated
  using (public.is_my_meal_plan(public.meal_plan_of_day(day_id)));

create policy "meal_alternatives: coach de su cliente" on public.meal_alternatives
  for all to authenticated
  using (public.can_manage_meal_plan(public.meal_plan_of_meal(meal_id)))
  with check (public.can_manage_meal_plan(public.meal_plan_of_meal(meal_id)));
create policy "meal_alternatives: cliente ve las suyas" on public.meal_alternatives
  for select to authenticated
  using (public.is_my_meal_plan(public.meal_plan_of_meal(meal_id)));
