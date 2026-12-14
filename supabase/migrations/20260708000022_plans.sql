-- Programas estándar (catálogo comercial): se asignan a clientes en venta,
-- renovación y alta manual. Distinto de public.programs (entrenamiento).
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price numeric(10, 2) not null check (price > 0),
  months int not null default 1 check (months between 1 and 36),
  description text not null default '',
  created_at timestamptz not null default now()
);

alter table public.plans enable row level security;

create policy "plans: equipo lee" on public.plans
  for select to authenticated
  using (public.my_role() is not null);

create policy "plans: admin gestiona" on public.plans
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');
