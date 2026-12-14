-- Recordatorios diarios sin duplicados — A10 de docs/AUDITORIA-2026-12-13.md
--
-- Aplicada en producción el 13-dic-2026, 22:07 UTC. Va ANTES que la web que la usa (src/app/api/cron/recordatorios). Si la web
-- llega primero, el cron no puede reclamar ninguna marca porque la tabla no existe: no
-- manda nada y responde 500. Ese día no sale el recordatorio, pero tampoco sale dos veces.
--
-- Qué añade:
--   reminder_sends: una fila por (cliente, tipo de recordatorio, día). El cron la reclama
--   ANTES de enviar (insert … on conflict do nothing returning) y solo manda el correo a
--   los clientes cuya fila ha insertado él. Antes no había marca: relanzar el cron a mano,
--   o que Vercel lo lanzase dos veces, repetía el correo a todos. Ahora una segunda pasada
--   el mismo día no reclama nada, y dos pasadas simultáneas se reparten los clientes (el
--   índice único las pone en fila). Si el envío falla, el cron borra las filas de ese lote
--   para que el siguiente pase lo reintente.
--
-- Solo la usa el cron, con service_role: anon y authenticated no la leen ni la escriben.
-- Cumple lo que exige el meta-test 00: account_id NOT NULL, RLS, la policy restrictiva
-- tenant_isolation y el trigger set_account_id. Con service role no hay sesión, así que el
-- trigger no puede deducir el negocio: el cron escribe account_id explícito (el del cliente).
--
-- App Flutter: no cambia ninguna tabla ni RPC del contrato (AGENTS.md). Solo añade.
--
-- Crece una fila por cliente con recordatorio y día (~365 por cliente y año). No hay
-- limpieza automática: si algún día pesa, basta con borrar lo anterior a 30 días.
--
-- Comprobar después de aplicar (solo lectura):
--   select has_table_privilege('authenticated', 'public.reminder_sends', 'select'),
--          has_table_privilege('service_role', 'public.reminder_sends', 'insert');  → false, true
--   select count(*) from public.reminder_sends;                                       → 0
--   select public.schema_version();                                                   → 20261213220735


create table public.reminder_sends (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  -- un valor por tipo de recordatorio; uno nuevo amplía este check en su migración
  kind text not null check (kind in ('sesiones_del_dia')),
  -- el día del negocio (Europe/Madrid) al que corresponde el recordatorio, no el de UTC
  day date not null,
  created_at timestamptz not null default now(),
  -- la marca: como mucho un recordatorio de cada tipo por cliente y día
  constraint reminder_sends_once unique (client_id, kind, day)
);

create index reminder_sends_account_id_idx on public.reminder_sends (account_id);

alter table public.reminder_sends enable row level security;

-- Mismo patrón que el resto de tablas de tenant. Sin policies permissive: authenticated no
-- ve ni toca ninguna fila, aunque algún día recibiese permisos sobre la tabla.
create policy tenant_isolation on public.reminder_sends
  as restrictive for all to authenticated
  using (account_id = (select public.current_account_id()));

create trigger set_account_id
  before insert on public.reminder_sends
  for each row execute function public.set_account_id_default();

revoke all on table public.reminder_sends from anon, authenticated;
grant all on table public.reminder_sends to service_role;
