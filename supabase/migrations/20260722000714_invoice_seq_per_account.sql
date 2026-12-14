-- Multi-tenant Fase 1 — Numeración de facturas por account
-- invoices tenía unique(year, seq): dos coaches colisionarían en el mismo (año, nº).
-- create_invoice (706) ya calcula la secuencia por account → la unicidad debe incluirlo.
-- team_invoices usa unique(user_id, year, month): user_id ya es de un solo account, sin cambio.

alter table public.invoices drop constraint if exists invoices_year_seq_key;
alter table public.invoices add constraint invoices_account_year_seq_key
  unique (account_id, year, seq);
