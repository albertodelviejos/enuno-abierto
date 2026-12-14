-- PAC: clientes, asignación a coach, anotaciones

create type public.patient_status as enum (
  'por_asignar', 'activo', 'pausado', 'finalizado'
);

create table public.patients (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads (id) on delete set null,
  full_name text not null,
  email text not null default '',
  phone text not null default '',
  instagram text not null default '',
  coach_id uuid references public.profiles (id),
  status public.patient_status not null default 'por_asignar',
  program text not null default '',
  period_start date,
  period_end date,
  amount_paid numeric(10, 2),
  whatsapp_group text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index patients_coach on public.patients (coach_id);

alter table public.patients enable row level security;

create policy "patients: admin y comercial gestionan" on public.patients
  for all to authenticated
  using (public.my_role() in ('admin', 'comercial'))
  with check (public.my_role() in ('admin', 'comercial'));

create policy "patients: coach ve los suyos" on public.patients
  for select to authenticated
  using (coach_id = auth.uid());

create policy "patients: coach edita los suyos" on public.patients
  for update to authenticated
  using (coach_id = auth.uid())
  with check (coach_id = auth.uid());

-- Lead vendido -> cliente por asignar + aviso a admins.
-- Único punto de conversión: el webhook de Stripe (PAY) pasará por aquí también.
create function public.handle_lead_sold()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'vendido' and old.status is distinct from 'vendido'
     and not exists (select 1 from public.patients where lead_id = new.id) then
    insert into public.patients (lead_id, full_name, email, phone, instagram)
    values (new.id, new.full_name, new.email, new.phone, new.instagram);

    insert into public.notifications (user_id, title, body, link)
    select p.id, 'Nuevo cliente por asignar', new.full_name, '/clientes'
    from public.profiles p
    where p.role = 'admin';
  end if;
  return new;
end;
$$;

create trigger on_lead_sold
  after update on public.leads
  for each row execute function public.handle_lead_sold();
