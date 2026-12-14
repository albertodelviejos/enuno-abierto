-- Relleno de los puntos de renovación: además del resultado se registra si
-- el cliente renueva o no.
alter table public.client_checkins
  add column renewed boolean;
