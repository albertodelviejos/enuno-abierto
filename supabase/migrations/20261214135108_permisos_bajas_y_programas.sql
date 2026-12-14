-- Permisos: bajas de staff en las reservas, y sesiones de programa de otro negocio
--
-- Cierra dos decisiones abiertas de docs/AUDITORIA-2026-12-13.md (PR #8, «Permisos»):
--   · «cancel_group_* y las policies "responsable o admin" siguen sin mirar active»;
--   · «la policy de program_sessions no comprueba el negocio del programa».
--
-- Aplicada en producción el 14-dic-2026, 13:51 UTC, con las comprobaciones de abajo en
-- verde antes y después (cuerpos nuevos: cancel_group_booking ab876af5…, cancel_group_session
-- b0b41c12…). Solo reescribe dos cuerpos de función (misma firma, mismos permisos) y
-- cinco policies. No toca tablas, columnas ni nada del contrato con la app Flutter
-- (supabase/tests/09_contrato_movil_test.sql no menciona ninguna de estas tablas ni RPC).
-- La web no cambia, así que da igual el orden: se puede aplicar antes o después del merge.
--
-- Comprobar ANTES en producción:
--   · Los dos cuerpos que se reescriben son los del repo:
--       select proname, md5(prosrc) from pg_proc
--        where oid in ('public.cancel_group_booking(uuid)'::regprocedure,
--                      'public.cancel_group_session(uuid)'::regprocedure);
--     cancel_group_booking 00d70af392d318e554ae00b282bdd43d (20260722000707_tenant_rpcs_reservas.sql)
--     cancel_group_session 14d89bda8ac73ff620ee400288c27e18 (20261213160503_seguridad_fase_1.sql)
--   · Ninguna sesión de programa cuelga de un programa de otro negocio (si hubiera alguna,
--     el WITH CHECK nuevo impediría editarla):
--       select count(*) from public.program_sessions ps
--         join public.programs p on p.id = ps.program_id
--        where ps.account_id is distinct from p.account_id;      -- 0 (14-dic: 0 de 18 885)
--   · Las policies que se cambian son las que este fichero da por hechas:
--       select tablename, policyname, qual, with_check from pg_policies
--        where schemaname = 'public'
--          and tablename in ('group_sessions', 'session_bookings', 'session_waitlist',
--                            'program_sessions');
--
-- Comprobar DESPUÉS: los md5 nuevos de los dos cuerpos coinciden con este fichero, y las
-- cinco policies llevan el texto nuevo.

set local lock_timeout = '5s';


-- 1. Bajas de staff en las reservas -----------------------------------------------------------
-- Desde la fase 4, my_role() devuelve NULL a un perfil con active = false, y con eso
-- can_manage_client() y todo lo que pasa por el rol ya le cierra la puerta. Quedaban seis
-- sitios que dan permiso solo por ser el coach responsable de una clase de grupo
-- (group_sessions.coach_id = auth.uid()), sin mirar el rol:
--   · las RPC cancel_group_booking y cancel_group_session. Son security definer y se saltan
--     la RLS: un coach dado de baja podía seguir cancelando reservas de sus clases, y las
--     propias clases;
--   · las policies «responsable o admin edita/borra» de group_sessions;
--   · la rama «coach de la clase» de las policies de lectura de session_bookings y
--     session_waitlist.
-- Las cuatro policies estaban cerradas en la práctica (sin rol no se lee group_sessions, y
-- la subconsulta de una policy pasa por la RLS), pero por casualidad, no por diseño. Ahora
-- las seis exigen rol, como las de clients desde la fase 4.

-- Cuerpo copiado de 20260722000707_tenant_rpcs_reservas.sql (su última definición). Cambia
-- solo la comprobación de quién puede cancelar la reserva de otro: el coach de la clase,
-- si sigue activo, o quien gestiona al cliente. El coalesce no cambia nada hoy (coach_id es
-- NOT NULL y can_manage_client no da NULL), pero un NULL ahí dejaba pasar a cualquiera.
create or replace function public.cancel_group_booking(p_booking uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  b record;
  s record;
  w record;
  v_min int;
  v_count int;
  v_promoted uuid;
begin
  select * into b from public.session_bookings
  where id = p_booking and account_id = public.current_account_id();
  if b.id is null or b.status = 'cancelada' then
    raise exception 'Reserva no encontrada';
  end if;

  select * into s from public.group_sessions where id = b.session_id for update;

  if b.client_id = public.my_client_id() then
    if s.starts_at <= now() then
      raise exception 'La sesión ya ha empezado';
    end if;
    select min_cancel_hours into v_min from public.booking_settings
    where account_id = public.current_account_id();
    if s.starts_at - make_interval(hours => coalesce(v_min, 0)) < now() then
      raise exception 'Fuera del plazo de cancelación';
    end if;
  elsif not coalesce(                                                       -- NUEVO
          (s.coach_id = auth.uid() and public.my_role() is not null)        -- NUEVO: activo
          or public.can_manage_client(b.client_id), false) then             -- NUEVO
    raise exception 'No autorizado';
  end if;

  update public.session_bookings
  set status = 'cancelada', canceled_at = now()
  where id = p_booking;

  if s.canceled_at is null and s.starts_at > now() then
    select count(*) into v_count from public.session_bookings
    where session_id = s.id and status <> 'cancelada';
    if v_count < s.capacity then
      select * into w from public.session_waitlist
      where session_id = s.id
      order by created_at
      limit 1;
      if w.id is not null then
        insert into public.session_bookings
          (session_id, client_id, pack_id, promoted_from_waitlist)
        values
          (s.id, w.client_id, public.pick_client_pack(w.client_id, s.starts_at), true)
        returning id into v_promoted;
        delete from public.session_waitlist where id = w.id;
        insert into public.notifications (user_id, title, body, link)
        select s.coach_id,
               'Plaza cubierta desde la lista de espera',
               c.full_name || ' — ' || s.title || ' · '
                 || to_char(s.starts_at at time zone 'Europe/Madrid', 'DD/MM HH24:MI'),
               '/reservas'
        from public.clients c
        where c.id = w.client_id;
      end if;
    end if;
  end if;

  return v_promoted;
end;
$$;

-- Cuerpo copiado de 20261213160503_seguridad_fase_1.sql (su última definición). Cambia solo
-- la comprobación: sin rol (cliente, o staff dado de baja) no; admin sí; coach, solo si la
-- clase es suya.
create or replace function public.cancel_group_session(p_session uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  s record;
begin
  select * into s from public.group_sessions
  where id = p_session and account_id = public.current_account_id();
  if s.id is null then
    raise exception 'Sesión no encontrada';
  end if;
  if public.my_role() is null                                              -- NUEVO: activo
     or (public.my_role() <> 'admin'                                       -- NUEVO
         and not coalesce(s.coach_id = auth.uid(), false)) then            -- NUEVO
    raise exception 'No autorizado';
  end if;
  update public.group_sessions set canceled_at = now()
  where id = p_session and canceled_at is null;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'email', c.email, 'name', c.full_name)), '[]'::jsonb)
    from public.session_bookings b
    join public.clients c on c.id = b.client_id
    where b.session_id = p_session and b.status <> 'cancelada'
      and c.account_id = public.current_account_id()
  );
end;
$$;

-- Las policies se cambian con ALTER: mismo nombre, misma orden y mismos roles.
-- Antes: (coach_id = auth.uid()) or (my_role() = 'admin')
alter policy "group_sessions: responsable o admin edita" on public.group_sessions
  using ((coach_id = (select auth.uid()) and (select public.my_role()) is not null)
         or (select public.my_role()) = 'admin')
  with check ((coach_id = (select auth.uid()) and (select public.my_role()) is not null)
              or (select public.my_role()) = 'admin');

alter policy "group_sessions: responsable o admin borra" on public.group_sessions
  using ((coach_id = (select auth.uid()) and (select public.my_role()) is not null)
         or (select public.my_role()) = 'admin');

-- Antes, la tercera rama era: exists (group_sessions s where s.id = session_id and
-- s.coach_id = auth.uid()). Las dos primeras no cambian. No vuelve la recursión de
-- 20261213220743: my_role() no lee ninguna de las tres tablas.
alter policy "session_bookings: cliente y equipo leen" on public.session_bookings
  using (client_id = public.my_client_id()
         or public.can_manage_client(client_id)
         or ((select public.my_role()) is not null
             and exists (select 1 from public.group_sessions s
                          where s.id = session_bookings.session_id
                            and s.coach_id = (select auth.uid()))));

alter policy "session_waitlist: cliente y equipo leen" on public.session_waitlist
  using (client_id = public.my_client_id()
         or public.can_manage_client(client_id)
         or ((select public.my_role()) is not null
             and exists (select 1 from public.group_sessions s
                          where s.id = session_waitlist.session_id
                            and s.coach_id = (select auth.uid()))));


-- 2. program_sessions: el programa tiene que ser del negocio activo ---------------------------
-- «coach y admin gestionan» solo miraba el rol. La FK program_id se salta la RLS, así que
-- un coach de A podía colgar sesiones de un programa de B, o mover una suya a él con un
-- update. tenant_isolation las dejaba en A, y assign_program ya no las copia desde la fase 4,
-- pero quedaban como basura en A, y al borrar el programa en B (on delete cascade)
-- desaparecían sin que A supiera por qué.
--
-- Mismo patrón que «client_programs: coach de su cliente». El USING no cambia: lo que ya
-- existe se puede leer y borrar; lo que se escriba tiene que apuntar a un programa propio.
-- Las escrituras de la web (program-editor, routine-editor) usan el programa que están
-- editando, que siempre es del negocio activo.
alter policy "program_sessions: coach y admin gestionan" on public.program_sessions
  with check ((select public.my_role()) in ('admin', 'coach')
              and exists (select 1 from public.programs p
                           where p.id = program_sessions.program_id
                             and p.account_id = (select public.current_account_id())));
