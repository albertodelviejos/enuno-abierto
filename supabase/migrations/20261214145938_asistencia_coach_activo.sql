-- Asistencia a las clases de grupo: el coach de la clase tiene que seguir activo
--
-- Lo dejó apuntado la PR #24. set_booking_attendance deja marcar la asistencia al coach
-- responsable de la clase sin mirar si sigue activo, y con ello gastar o devolver usos del
-- bono del cliente. Es el mismo hueco que la #23 cerró en cancel_group_booking y
-- cancel_group_session: la función es security definer y se salta la RLS, así que un coach
-- dado de baja (profiles.active = false) podía seguir usándola en sus clases.
--
-- Aplicada en producción el 14-dic-2026, 14:59 UTC, por el MCP de Supabase, que la
-- registró como 20261214145938: de ahí el nombre del fichero. Se escribió como
-- 20261214180000; al aplicarla quedó por debajo de 20261214170000_fk_entre_negocios.sql,
-- así que SCHEMA_EXPECTED no cambia y /api/health no distingue si esta está aplicada.
-- Es independiente de aquella: solo cambia el cuerpo de una función.
--
-- Reescribe un cuerpo de función (misma firma, mismos permisos). No toca tablas, policies
-- ni nada del contrato con la app Flutter.
--
-- Comprobado ANTES en producción:
--   select md5(prosrc) from pg_proc
--    where oid = 'public.set_booking_attendance(uuid,text)'::regprocedure;
--   → 1202d779d9bb781a6798febbb32d30af (20260722000707_tenant_rpcs_reservas.sql)
--
-- Comprobado DESPUÉS:
--   select md5(prosrc), prosecdef,
--          has_function_privilege('authenticated', oid, 'execute') as authenticated,
--          has_function_privilege('anon', oid, 'execute') as anon
--     from pg_proc where oid = 'public.set_booking_attendance(uuid,text)'::regprocedure;
--   → 9af94e6944cf06a9c53e5ea7d453786d, true, true, false

set local lock_timeout = '5s';

-- Cuerpo copiado de 20260722000707_tenant_rpcs_reservas.sql (su última definición). Cambia
-- solo la comprobación de quién puede marcar la asistencia: el coach de la clase si sigue
-- activo, o quien gestiona al cliente (can_manage_client ya mira active desde la fase 4).
-- El coalesce no cambia nada hoy (coach_id es NOT NULL), pero un NULL ahí dejaba pasar a
-- cualquiera, igual que en cancel_group_booking.
create or replace function public.set_booking_attendance(p_booking uuid, p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  b record;
  v_coach uuid;
begin
  if p_status not in ('reservada', 'asistio', 'no_show') then
    raise exception 'Estado no válido';
  end if;
  select * into b from public.session_bookings
  where id = p_booking and account_id = public.current_account_id();
  if b.id is null or b.status = 'cancelada' then
    raise exception 'Reserva no encontrada';
  end if;
  select coach_id into v_coach from public.group_sessions where id = b.session_id;
  if not coalesce(                                                         -- NUEVO
          (v_coach = auth.uid() and public.my_role() is not null)          -- NUEVO: activo
          or public.can_manage_client(b.client_id), false) then            -- NUEVO
    raise exception 'No autorizado';
  end if;

  update public.session_bookings set status = p_status where id = p_booking;

  if p_status = 'asistio' and b.pack_id is not null then
    if (select count(*) from public.pack_uses u where u.pack_id = b.pack_id)
       < (select total_uses from public.session_packs where id = b.pack_id) then
      insert into public.pack_uses (pack_id, booking_id)
      values (b.pack_id, p_booking)
      on conflict (booking_id) do nothing;
    end if;
  elsif p_status <> 'asistio' then
    delete from public.pack_uses where booking_id = p_booking;
  end if;
end;
$$;
