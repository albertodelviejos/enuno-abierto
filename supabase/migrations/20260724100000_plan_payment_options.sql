-- Modalidades de pago por plan + precio acordado por cliente.
-- Un plan puede ofrecerse en varias modalidades (contado, 4x399, 6x233…) sin
-- duplicar el plan (que además define la estructura de seguimiento). El
-- cliente puede quedar ligado a una modalidad o, para acuerdos puntuales
-- (promos), llevar un precio acordado propio. paymentTracking espera:
-- agreed_price > modalidad del cliente > fraccionado legado > precio del plan.

create table public.plan_payment_options (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  plan_id uuid not null references public.plans (id) on delete cascade,
  label text not null,
  total numeric(10, 2) not null check (total > 0),
  installments int check (installments between 2 and 36),
  installment_amount numeric(10, 2) check (installment_amount > 0),
  created_at timestamptz not null default now()
);
create index plan_payment_options_account_id_idx on public.plan_payment_options (account_id);
create index plan_payment_options_plan_idx on public.plan_payment_options (plan_id);

alter table public.plan_payment_options enable row level security;

-- frontera dura de tenant (coherente con la migración 703) + auto-stamp del account
create policy tenant_isolation on public.plan_payment_options
  as restrictive for all to authenticated
  using (account_id = public.current_account_id());
create trigger set_account_id before insert on public.plan_payment_options
  for each row execute function public.set_account_id_default();

create policy "payment_options: equipo lee" on public.plan_payment_options
  for select to authenticated
  using (account_id = public.current_account_id() and public.my_role() is not null);

create policy "payment_options: admin gestiona" on public.plan_payment_options
  for all to authenticated
  using (account_id = public.current_account_id() and public.my_role() = 'admin')
  with check (account_id = public.current_account_id() and public.my_role() = 'admin');

alter table public.clients
  add column payment_option_id uuid references public.plan_payment_options (id) on delete set null,
  add column agreed_price numeric(10, 2) check (agreed_price > 0);
