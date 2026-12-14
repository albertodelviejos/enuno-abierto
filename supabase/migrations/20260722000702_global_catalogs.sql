-- Multi-tenant Fase 1 — Catálogos globales (exercises, foods)
-- Estas dos tablas son compartidas: null = catálogo base (seed/off) visible por todos;
-- account_id no nulo = ejercicio/alimento custom del coach. Se les añade account_id
-- nullable (se queda nullable para siempre, a diferencia de las tablas tenant) y policies
-- "lee base o propios" / "gestiona solo los propios".
--
-- Nota ETL (Fase 4): exercises y foods usan PK bigint identity → los ids de las filas
-- 'propio' colisionan al fusionar instancias, y recipe_ingredients.food_id los referencia.
-- Requiere remapeo de ids en el ETL. Ver docs/PLAN-MULTITENANT.md §3.

-- Trigger genérico: rellena account_id con el tenant actual si el insert llega sin él.
-- Reduce el cambio en el código de la app (los inserts existentes siguen valiendo) y,
-- junto al with check de las policies, impide escribir en base o en otro tenant.
-- Se reutiliza para las tablas tenant en la migración de policies (Fase 4).
create function public.set_account_id_default()
returns trigger
language plpgsql set search_path to ''
as $$
begin
  if new.account_id is null then
    new.account_id := public.current_account_id();
  end if;
  return new;
end;
$$;

-- exercises -------------------------------------------------------------------
alter table public.exercises
  add column account_id uuid references public.accounts (id) on delete cascade;
create index exercises_account_id_idx on public.exercises (account_id);

create trigger set_account_id before insert on public.exercises
  for each row execute function public.set_account_id_default();

drop policy "exercises: equipo lee" on public.exercises;
drop policy "exercises: coach y admin gestionan" on public.exercises;

create policy "exercises: lee base o propios" on public.exercises
  for select to authenticated
  using (account_id is null or account_id = public.current_account_id());
create policy "exercises: gestiona los propios" on public.exercises
  for all to authenticated
  using (public.my_role() in ('admin', 'coach') and account_id = public.current_account_id())
  with check (public.my_role() in ('admin', 'coach') and account_id = public.current_account_id());

-- foods -----------------------------------------------------------------------
alter table public.foods
  add column account_id uuid references public.accounts (id) on delete cascade;
create index foods_account_id_idx on public.foods (account_id);

create trigger set_account_id before insert on public.foods
  for each row execute function public.set_account_id_default();

drop policy "foods: autenticados leen" on public.foods;
drop policy "foods: coach y admin gestionan" on public.foods;

create policy "foods: lee base o propios" on public.foods
  for select to authenticated
  using (account_id is null or account_id = public.current_account_id());
create policy "foods: gestiona los propios" on public.foods
  for all to authenticated
  using (public.my_role() in ('admin', 'coach') and account_id = public.current_account_id())
  with check (public.my_role() in ('admin', 'coach') and account_id = public.current_account_id());
