-- Fase 3 paridad nutrición (NUT-01/02): base de alimentos y recetas.
--
-- foods: macros por 100 g. source distingue el seed inicial ('seed'), los
-- alimentos dados de alta por el equipo ('propio') y los importados de Open
-- Food Facts ('off', con off_code para deduplicar). unit_grams (opcional) son
-- los gramos de una unidad típica ("1 huevo" = 60) para mostrar raciones
-- amables en la app del cliente.

create table public.foods (
  id bigint generated always as identity primary key,
  name text not null,
  category text not null default '',
  kcal numeric not null default 0 check (kcal >= 0),
  protein_g numeric not null default 0 check (protein_g >= 0),
  carbs_g numeric not null default 0 check (carbs_g >= 0),
  fat_g numeric not null default 0 check (fat_g >= 0),
  fiber_g numeric not null default 0 check (fiber_g >= 0),
  unit_grams numeric check (unit_grams > 0),
  source text not null default 'propio' check (source in ('seed', 'propio', 'off')),
  off_code text not null default '',
  created_at timestamptz not null default now()
);

alter table public.foods enable row level security;

-- Legible por cualquier autenticado: el cliente necesita nombres y macros
-- para ver su plan (mismo criterio que exercises en la app del cliente).
create policy "foods: autenticados leen" on public.foods
  for select to authenticated using (true);
create policy "foods: coach y admin gestionan" on public.foods
  for all to authenticated
  using (public.my_role() in ('admin', 'coach'))
  with check (public.my_role() in ('admin', 'coach'));

-- Recetas: plato con ingredientes (las macros se calculan en la app a partir
-- de los ingredientes) y preparación en texto. servings = raciones que salen
-- de las cantidades indicadas; las macros por ración dividen entre servings.
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  preparation text not null default '',
  tags text not null default '',
  servings int not null default 1 check (servings >= 1),
  created_at timestamptz not null default now()
);

create table public.recipe_ingredients (
  id bigint generated always as identity primary key,
  -- sin cascade en food_id: borrar un alimento usado en recetas debe fallar
  -- (si borrase en cascada cambiarían las macros de la receta en silencio)
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  food_id bigint not null references public.foods (id),
  grams numeric not null check (grams > 0),
  note text not null default '',
  position int not null default 0
);
create index recipe_ingredients_recipe on public.recipe_ingredients (recipe_id);

alter table public.recipes enable row level security;
alter table public.recipe_ingredients enable row level security;

create policy "recipes: autenticados leen" on public.recipes
  for select to authenticated using (true);
create policy "recipes: coach y admin gestionan" on public.recipes
  for all to authenticated
  using (public.my_role() in ('admin', 'coach'))
  with check (public.my_role() in ('admin', 'coach'));

create policy "recipe_ingredients: autenticados leen" on public.recipe_ingredients
  for select to authenticated using (true);
create policy "recipe_ingredients: coach y admin gestionan" on public.recipe_ingredients
  for all to authenticated
  using (public.my_role() in ('admin', 'coach'))
  with check (public.my_role() in ('admin', 'coach'));
