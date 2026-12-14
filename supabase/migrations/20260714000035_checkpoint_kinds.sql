-- Tipos de punto de seguimiento simplificados: control, llamada, renovación
-- y fin de programa. Los "cambio de bloque" existentes pasan a control.
update public.plan_checkpoints set kind = 'control' where kind = 'cambio_bloque';

alter table public.plan_checkpoints drop constraint plan_checkpoints_kind_check;
alter table public.plan_checkpoints add constraint plan_checkpoints_kind_check
  check (kind in ('control', 'llamada', 'renovacion', 'final'));
