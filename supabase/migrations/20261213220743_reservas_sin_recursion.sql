-- Reservas: las policies de group_sessions y session_bookings dejan de leerse en círculo
--
-- Aplicada en producción el 13-dic-2026, 22:07 UTC, justo después de las otras dos de la
-- fase 4. Se podía aplicar sola: no depende de las
-- otras dos migraciones ni ellas de esta.
--
-- El fallo (confirmado en el CI sobre una base limpia, y en producción por el texto de
-- las policies, 13-dic):
--   · «group_sessions: cliente ve sus reservadas» consulta session_bookings;
--   · la policy de lectura de session_bookings (y la de session_waitlist) consulta
--     group_sessions para saber si quien lee es el coach responsable;
--   · Postgres expande las policies de cada tabla al planificar, y corta con 42P17
--     «infinite recursion detected in policy». Cualquier SELECT de un usuario con sesión
--     sobre group_sessions, session_bookings o session_waitlist falla, y también un
--     UPDATE con WHERE sobre group_sessions. Las RPC security definer
--     (available_group_sessions, book_group_session, session_roster…) no lo notan.
--
-- Efecto en la web: la página Reservas del panel (src/app/(app)/reservas/page.tsx) lee
-- group_sessions con la sesión del usuario. Antes de la fase 3 el error se tragaba y la
-- página salía vacía; desde la fase 3 (must()) enseña la página de error.
--
-- Además, la policy del cliente tenía un bug: dentro del subselect, `b.session_id = id`
-- resolvía `id` como b.id (la columna de session_bookings), así que nunca casaba. El
-- cliente no habría visto sus sesiones reservadas ni sin la recursión.
--
-- Arreglo: la reserva del cliente se comprueba con una función security definer, que lee
-- session_bookings sin pasar por sus policies. group_sessions deja de consultar otra tabla
-- con RLS y el ciclo se rompe. No se afloja ninguna policy: el staff ve lo mismo que antes
-- (lo de su negocio) y el cliente, las sesiones que tiene reservadas, que era la intención.
--
-- Producción, 13-dic: 0 filas en group_sessions, session_bookings y session_waitlist.
-- La app Flutter no lee estas tablas.
--
-- Comprobar después de aplicar (solo lectura): la página Reservas del panel abre, y
--   select pg_get_expr(polqual, polrelid) from pg_policy
--    where polname = 'group_sessions: cliente ve sus reservadas';
--   → is_my_session_booking(id)

-- ¿Tiene el cliente de la sesión una reserva viva en esta sesión de grupo? Sin sesión de
-- cliente (staff, anon), my_client_id() es NULL y la respuesta es false.
create function public.is_my_session_booking(p_session uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select exists (
    select 1
      from public.session_bookings b
     where b.session_id = p_session
       and b.client_id = public.my_client_id()
       and b.status <> 'cancelada'
  )
$$;

revoke all on function public.is_my_session_booking(uuid) from public, anon;
grant execute on function public.is_my_session_booking(uuid) to authenticated, service_role;

-- Mismo nombre, comando, roles y tipo: solo cambia la expresión.
alter policy "group_sessions: cliente ve sus reservadas" on public.group_sessions
  using (public.is_my_session_booking(id));
