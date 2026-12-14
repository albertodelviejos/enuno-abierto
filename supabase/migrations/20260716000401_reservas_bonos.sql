-- Fase 4 (RSV-04): bonos de sesiones — paquetes de N usos por cliente.
--
-- session_packs: el coach/admin lo asigna a mano (la venta con Stripe queda
-- pendiente). pack_uses registra cada consumo (uno por reserva asistida, lo
-- inserta set_booking_attendance en 20260716000403); el saldo restante se
-- calcula como total_uses - count(pack_uses).

create table public.session_packs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null default 'Bono de sesiones',
  total_uses int not null check (total_uses > 0),
  expires_at date,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index session_packs_client on public.session_packs (client_id);

create table public.pack_uses (
  id bigint generated always as identity primary key,
  pack_id uuid not null references public.session_packs (id) on delete cascade,
  -- booking_id nullable: un pack borrado no debe borrar la reserva; el unique
  -- hace idempotente el descuento por asistencia
  booking_id uuid unique,
  created_at timestamptz not null default now()
);

create index pack_uses_pack on public.pack_uses (pack_id);

alter table public.session_packs enable row level security;
alter table public.pack_uses enable row level security;

create policy "session_packs: cliente ve los suyos" on public.session_packs
  for select to authenticated using (client_id = public.my_client_id());
create policy "session_packs: equipo de su cliente lee" on public.session_packs
  for select to authenticated using (public.can_manage_client(client_id));
create policy "session_packs: equipo de su cliente gestiona" on public.session_packs
  for insert to authenticated with check (public.can_manage_client(client_id));
create policy "session_packs: equipo de su cliente edita" on public.session_packs
  for update to authenticated
  using (public.can_manage_client(client_id))
  with check (public.can_manage_client(client_id));
create policy "session_packs: equipo de su cliente borra" on public.session_packs
  for delete to authenticated using (public.can_manage_client(client_id));

-- pack_uses: solo lectura; escribe set_booking_attendance (security definer)
create policy "pack_uses: cliente y equipo leen" on public.pack_uses
  for select to authenticated using (
    exists (
      select 1 from public.session_packs p
      where p.id = pack_id
        and (p.client_id = public.my_client_id()
             or public.can_manage_client(p.client_id))
    )
  );

-- Pack activo con usos restantes para una fecha dada: el más próximo a
-- caducar primero. Lo usan book_group_session y la promoción de lista de
-- espera para enlazar la reserva a un bono.
create function public.pick_client_pack(p_client uuid, p_when timestamptz)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select p.id from public.session_packs p
  where p.client_id = p_client
    and (p.expires_at is null
         or p.expires_at >= (p_when at time zone 'Europe/Madrid')::date)
    and (select count(*) from public.pack_uses u where u.pack_id = p.id)
        < p.total_uses
  order by p.expires_at asc nulls last, p.created_at
  limit 1
$$;

revoke execute on function public.pick_client_pack(uuid, timestamptz) from anon;
