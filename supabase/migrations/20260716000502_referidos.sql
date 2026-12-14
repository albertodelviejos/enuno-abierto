-- Fase 5 (RET-03): referidos.
--
-- Cada cliente tiene un código único; su enlace lleva a la landing de
-- agendado (/agenda?ref=CODIGO). El endpoint público de reserva resuelve el
-- código y guarda referred_by en el lead; al convertirse el lead en cliente
-- (trigger handle_lead_sold) un before-insert copia la atribución al cliente
-- y avisa al coach del referidor para aplicar la recompensa (texto
-- configurable en referral_settings).

-- código legible de 8 caracteres; backfill determinista desde el id
alter table public.clients add column referral_code text;
update public.clients set referral_code = upper(substr(md5(id::text), 1, 8));
-- colisiones (improbables): regenerar las filas duplicadas
update public.clients c
   set referral_code = upper(substr(md5(c.id::text || random()::text), 1, 8))
 where exists (
   select 1 from public.clients o
   where o.referral_code = c.referral_code and o.id < c.id
 );
alter table public.clients add constraint clients_referral_code_key unique (referral_code);

create function public.gen_referral_code()
returns text
language plpgsql volatile set search_path = ''
as $$
declare v text;
begin
  loop
    v := upper(substr(md5(gen_random_uuid()::text), 1, 8));
    exit when not exists (
      select 1 from public.clients where referral_code = v
    );
  end loop;
  return v;
end;
$$;

alter table public.clients
  alter column referral_code set default public.gen_referral_code(),
  alter column referral_code set not null;

alter table public.clients
  add column referred_by uuid references public.clients (id) on delete set null;
create index clients_referred_by on public.clients (referred_by)
  where referred_by is not null;

-- el lead captura la atribución en el agendado público
alter table public.leads
  add column referred_by uuid references public.clients (id) on delete set null;

-- recompensa configurable (texto libre: "1 mes gratis", "descuento 20 €"...)
create table public.referral_settings (
  id int primary key default 1 check (id = 1),
  reward text not null default ''
);
insert into public.referral_settings (id, reward) values (1, '');

alter table public.referral_settings enable row level security;

-- el cliente ve la recompensa en /mi/perfil; el equipo también
create policy "referral_settings: todos leen" on public.referral_settings
  for select to authenticated using (true);

create policy "referral_settings: admin gestiona" on public.referral_settings
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

-- cuántos ha traído ya (por RLS el cliente solo ve su propia fila de clients)
create function public.my_referred_count()
returns int
language sql stable security definer set search_path = ''
as $$
  select count(*)::int from public.clients
  where referred_by = public.my_client_id()
$$;

revoke execute on function public.my_referred_count() from anon;

-- atribución automática al convertirse el lead en cliente
create function public.handle_client_referral()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_ref uuid;
  v_referrer public.clients;
begin
  if new.lead_id is null or new.referred_by is not null then
    return new;
  end if;
  select l.referred_by into v_ref
  from public.leads l where l.id = new.lead_id;
  if v_ref is null then
    return new;
  end if;

  new.referred_by := v_ref;

  select * into v_referrer from public.clients where id = v_ref;
  insert into public.notifications (user_id, title, body, link)
  select p.id,
         'Nuevo cliente referido 🎁',
         new.full_name || ' viene referido por ' || v_referrer.full_name
           || ' — recuerda aplicar la recompensa',
         '/referidos'
  from public.profiles p
  where p.role = 'admin'
     or (p.role = 'coach' and p.id = v_referrer.coach_id);

  return new;
end;
$$;

create trigger on_client_referral
  before insert on public.clients
  for each row execute function public.handle_client_referral();

-- pestaña Referidos en el panel (nav data-driven), justo después de Clientes
do $$
declare
  r public.app_role;
  p int;
begin
  foreach r in array array['admin', 'coach']::public.app_role[] loop
    select position + 1 into p
    from public.role_tabs where role = r and tab_key = 'clientes';
    if p is null then p := 89; end if;
    update public.role_tabs set position = position + 1
      where role = r and position >= p and position < 90;
    insert into public.role_tabs (role, tab_key, label, position)
      values (r, 'referidos', 'Referidos', p);
  end loop;
end $$;
