-- Congelar cliente (lesión, viaje...): la pausa lleva fecha de fin.
-- El cron de recordatorios reactiva automáticamente al vencer.
alter table clients add column paused_until date;
