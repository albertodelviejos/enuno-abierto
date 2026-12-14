-- Nuevo tipo de punto de seguimiento: control de bloque (se rellena con los
-- mismos campos que fin de programa).
alter table public.plan_checkpoints drop constraint plan_checkpoints_kind_check;
alter table public.plan_checkpoints add constraint plan_checkpoints_kind_check
  check (kind in ('control', 'control_bloque', 'llamada', 'renovacion', 'final'));
