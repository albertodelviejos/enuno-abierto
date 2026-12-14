-- Multi-tenant Fase 1 — Settings singleton → uno por account
-- landing_config / booking_settings / referral_settings / calendly_settings tenían
-- `id int primary key default 1 check (id = 1)`: una única fila en toda la BD. En el pool
-- cada account necesita la suya. Se elimina el seed huérfano (account_id null, invisible),
-- se tira la columna id (arrastra su check y su PK) y account_id pasa a ser PK NOT NULL
-- (una fila de settings por account, creada en el provisioning / estampada por el ETL).
--
-- OJO app: todo `where id = 1` sobre estas tablas debe pasar a
-- `where account_id = current_account_id()`. Ya hecho en los RPCs (create_invoice,
-- create_team_invoice, cancel_group_booking, available_group_sessions); falta barrer las
-- rutas API/UI. Al tirar la columna id, esos accesos fallarán en alto (mejor que datos
-- equivocados) hasta actualizarlos.

do $$
declare
  t text;
begin
  foreach t in array array[
    'landing_config', 'booking_settings', 'referral_settings', 'calendly_settings'
  ] loop
    -- pool fresco: borra el seed singleton (account null). Conversión in-place: la fila real
    -- ya fue estampada con account #1 en la 703 → NO se borra (se conserva el branding real).
    execute format('delete from public.%I where account_id is null', t);
    execute format('alter table public.%I drop column id', t);     -- arrastra check(id=1) + PK
    execute format('alter table public.%I alter column account_id set not null', t);
    execute format('alter table public.%I add primary key (account_id)', t);
  end loop;
end $$;
