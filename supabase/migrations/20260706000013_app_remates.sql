-- P2 APP remates: recursos para el cliente, perfil editable y recordatorio diario

-- APP-08: recursos y videos que el equipo publica para los clientes
create table public.client_resources (
  id bigint generated always as identity primary key,
  title text not null,
  url text not null default '',
  description text not null default '',
  position int not null default 0,
  created_at timestamptz not null default now()
);

alter table public.client_resources enable row level security;

create policy "client_resources: autenticados leen" on public.client_resources
  for select to authenticated using (true);

create policy "client_resources: coach y admin gestionan" on public.client_resources
  for all to authenticated
  using (public.my_role() in ('admin', 'coach'))
  with check (public.my_role() in ('admin', 'coach'));

-- APP-10: preferencia del recordatorio diario
alter table public.patients add column daily_reminder boolean not null default true;

-- APP-11: el cliente edita sus datos de contacto/fiscales y su preferencia
create function public.update_my_profile(
  p_phone text,
  p_tax_name text,
  p_tax_id text,
  p_tax_address text,
  p_daily_reminder boolean
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.patients
  set phone = coalesce(p_phone, phone),
      tax_name = coalesce(p_tax_name, tax_name),
      tax_id = coalesce(p_tax_id, tax_id),
      tax_address = coalesce(p_tax_address, tax_address),
      daily_reminder = coalesce(p_daily_reminder, daily_reminder)
  where id = public.my_patient_id();
  if not found then
    raise exception 'No autorizado';
  end if;
end;
$$;

revoke execute on function public.update_my_profile(text, text, text, text, boolean) from anon;
