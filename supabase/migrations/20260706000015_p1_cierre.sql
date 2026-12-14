-- Cierre de P1: facturas (REN-03) y mensajes por semana de programa (LIB-06).
-- ONB-01 y LIB-05 son solo UI sobre forms/landing_config existentes.

-- LIB-06: mensajes in-app por semana: [{week, text}]
alter table public.programs add column week_messages jsonb not null default '[]';

-- Mensajes de la semana en curso de los programas activos del cliente
create function public.my_week_messages()
returns table (message text)
language sql stable security definer set search_path = ''
as $$
  with base as (
    select p.week_messages,
      pp.start_date - (extract(isodow from pp.start_date)::int - 1)
        + case when extract(isodow from pp.start_date)::int > 5 then 7 else 0 end as monday
    from public.patient_programs pp
    join public.programs p on p.id = pp.program_id
    where pp.patient_id = public.my_patient_id() and pp.active
  )
  select wm->>'text'
  from base
  cross join lateral jsonb_array_elements(base.week_messages) wm
  where (wm->>'week')::int = ((current_date - monday) / 7) + 1
    and coalesce(wm->>'text', '') <> ''
$$;

revoke execute on function public.my_week_messages() from anon;

-- REN-03: facturas con numeración por año y snapshot fiscal de ambas partes
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  year int not null,
  seq int not null,
  payment_id uuid not null unique references public.payments (id) on delete restrict,
  patient_id uuid references public.patients (id) on delete set null,
  date date not null default current_date,
  concept text not null,
  total numeric not null,
  vat_rate numeric not null default 21,
  seller jsonb not null default '{}',
  buyer jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (year, seq)
);

alter table public.invoices enable row level security;

create policy "invoices: equipo lee" on public.invoices
  for select to authenticated using (public.my_role() is not null);
create policy "invoices: cliente ve las suyas" on public.invoices
  for select to authenticated using (patient_id = public.my_patient_id());

-- Única vía de creación (numeración correlativa sin huecos por RLS)
create function public.create_invoice(p_payment uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_pay record;
  v_patient record;
  v_invoice uuid;
  v_year int := extract(year from current_date)::int;
  v_seq int;
begin
  if public.my_role() not in ('admin', 'comercial') then
    raise exception 'No autorizado';
  end if;

  select id into v_invoice from public.invoices where payment_id = p_payment;
  if found then
    return v_invoice;
  end if;

  select * into v_pay from public.payments where id = p_payment and status = 'pagado';
  if not found then
    raise exception 'El pago no existe o no está pagado';
  end if;

  select * into v_patient from public.patients
  where id = v_pay.patient_id
     or (v_pay.lead_id is not null and lead_id = v_pay.lead_id)
  limit 1;
  if not found then
    raise exception 'Sin cliente asociado al pago';
  end if;

  select coalesce(max(seq), 0) + 1 into v_seq from public.invoices where year = v_year;

  insert into public.invoices (year, seq, payment_id, patient_id, concept, total, seller, buyer)
  values (
    v_year, v_seq, p_payment, v_patient.id,
    v_pay.program || ' — ' || v_pay.months || ' meses',
    v_pay.amount,
    coalesce((select data->'company' from public.landing_config where id = 1), '{}'::jsonb),
    jsonb_build_object(
      'name', coalesce(nullif(v_patient.tax_name, ''), v_patient.full_name),
      'nif', v_patient.tax_id,
      'address', v_patient.tax_address,
      'email', v_patient.email
    )
  ) returning id into v_invoice;

  return v_invoice;
end;
$$;

revoke execute on function public.create_invoice(uuid) from anon;
