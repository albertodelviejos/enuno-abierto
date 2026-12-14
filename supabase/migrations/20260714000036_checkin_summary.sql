-- Relleno por tipo de punto: las llamadas llevan resumen además del resultado.
alter table public.client_checkins
  add column summary text not null default '';
