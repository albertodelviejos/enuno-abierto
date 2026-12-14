-- P2 FIN: gastos, condiciones laborales, facturas del equipo y resumen financiero

-- FIN-01: gastos manuales con categoría
create table public.expenses (
  id bigint generated always as identity primary key,
  date date not null default current_date,
  category text not null default 'general',
  concept text not null,
  amount numeric not null,
  created_at timestamptz not null default now()
);

alter table public.expenses enable row level security;
create policy "expenses: admin gestiona" on public.expenses
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

-- FIN-02: condiciones laborales por miembro
create table public.member_terms (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  base_salary numeric not null default 0,     -- fijo mensual (bruto)
  commission_pct numeric not null default 0,  -- % sobre ventas atribuidas
  irpf_pct numeric not null default 15,
  tax_name text not null default '',
  tax_id text not null default '',
  tax_address text not null default ''
);

alter table public.member_terms enable row level security;
create policy "member_terms: admin gestiona" on public.member_terms
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');
create policy "member_terms: cada uno ve las suyas" on public.member_terms
  for select to authenticated using (user_id = auth.uid());

-- Ventas atribuidas a un miembro en un mes:
--   comercial -> pagos de venta de leads con cita suya
--   coach     -> renovaciones de sus clientes
create function public.member_sales(p_user uuid, p_year int, p_month int)
returns numeric
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(p.amount), 0)
  from public.payments p
  where p.status = 'pagado'
    and p.paid_at >= make_date(p_year, p_month, 1)
    and p.paid_at < make_date(p_year, p_month, 1) + interval '1 month'
    and (
      exists (select 1 from public.appointments a
              where a.lead_id = p.lead_id and a.closer_id = p_user)
      or exists (select 1 from public.patients pa
                 where pa.id = p.patient_id and pa.coach_id = p_user)
    )
$$;

-- FIN-03: facturas del equipo (fijo + comisión, con retención IRPF)
create table public.team_invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  year int not null,
  month int not null check (month between 1 and 12),
  base numeric not null,
  sales_total numeric not null,
  commission numeric not null,
  irpf_pct numeric not null,
  status text not null default 'pendiente' check (status in ('pendiente', 'pagada')),
  paid_at timestamptz,
  seller jsonb not null default '{}', -- datos fiscales del miembro
  buyer jsonb not null default '{}',  -- datos fiscales de la empresa
  created_at timestamptz not null default now(),
  unique (user_id, year, month)
);

alter table public.team_invoices enable row level security;
create policy "team_invoices: admin gestiona" on public.team_invoices
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');
create policy "team_invoices: cada uno ve las suyas" on public.team_invoices
  for select to authenticated using (user_id = auth.uid());

create function public.create_team_invoice(p_user uuid, p_year int, p_month int)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_terms record;
  v_profile record;
  v_sales numeric;
  v_id uuid;
begin
  if public.my_role() <> 'admin' then
    raise exception 'No autorizado';
  end if;

  select id into v_id from public.team_invoices
  where user_id = p_user and year = p_year and month = p_month;
  if found then
    return v_id;
  end if;

  select * into v_terms from public.member_terms where user_id = p_user;
  if not found then
    raise exception 'Sin condiciones laborales definidas';
  end if;
  select * into v_profile from public.profiles where id = p_user;

  v_sales := public.member_sales(p_user, p_year, p_month);

  insert into public.team_invoices
    (user_id, year, month, base, sales_total, commission, irpf_pct, seller, buyer)
  values (
    p_user, p_year, p_month,
    v_terms.base_salary,
    v_sales,
    round(v_sales * v_terms.commission_pct / 100, 2),
    v_terms.irpf_pct,
    jsonb_build_object(
      'name', coalesce(nullif(v_terms.tax_name, ''), v_profile.full_name),
      'nif', v_terms.tax_id,
      'address', v_terms.tax_address
    ),
    coalesce((select data->'company' from public.landing_config where id = 1), '{}'::jsonb)
  ) returning id into v_id;

  return v_id;
end;
$$;

-- FIN-04: mi salario (miembro): condiciones + ventas del mes en curso
create function public.my_compensation()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'base', t.base_salary,
    'commission_pct', t.commission_pct,
    'irpf_pct', t.irpf_pct,
    'sales_month', public.member_sales(auth.uid(),
      extract(year from current_date)::int, extract(month from current_date)::int)
  )
  from public.member_terms t
  where t.user_id = auth.uid()
$$;

-- Resumen para las gráficas: ingresos vs gastos por mes + gastos por categoría
create function public.finance_summary(p_from date, p_to date)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when public.my_role() <> 'admin' then null else jsonb_build_object(
    'months', (
      select coalesce(jsonb_agg(row order by row->>'month'), '[]'::jsonb) from (
        select jsonb_build_object(
          'month', to_char(m, 'YYYY-MM'),
          'income', coalesce((select sum(amount) from public.payments
            where status = 'pagado' and paid_at >= m and paid_at < m + interval '1 month'), 0),
          'expenses', coalesce((select sum(amount) from public.expenses
            where date >= m and date < m + interval '1 month'), 0)
            + coalesce((select sum(base + commission) from public.team_invoices
            where status = 'pagada' and make_date(year, month, 1) = m), 0)
        ) as row
        from generate_series(date_trunc('month', p_from), date_trunc('month', p_to), '1 month') m
      ) t
    ),
    'by_category', (
      select coalesce(jsonb_object_agg(category, total), '{}'::jsonb) from (
        select category, sum(amount) as total from public.expenses
        where date between p_from and p_to group by category
        union all
        select 'equipo', sum(base + commission) from public.team_invoices
        where status = 'pagada'
          and make_date(year, month, 1) between date_trunc('month', p_from) and p_to
        having sum(base + commission) is not null
      ) c
    )
  ) end
$$;

revoke execute on function public.member_sales(uuid, int, int) from anon;
revoke execute on function public.create_team_invoice(uuid, int, int) from anon;
revoke execute on function public.my_compensation() from anon;
revoke execute on function public.finance_summary(date, date) from anon;

-- Pestaña Finanzas para el admin
update public.role_tabs set position = position + 1
where role = 'admin' and position >= 6;
insert into public.role_tabs (role, tab_key, label, position)
values ('admin', 'finanzas', 'Finanzas', 6);
