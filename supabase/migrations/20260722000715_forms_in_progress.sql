-- "Tu Progreso" (app de cliente): qué formularios se muestran deja de depender del `kind`
-- y pasa a un flag explícito `in_progress`, para que el coach los añada/quite a esa sección.
alter table public.forms
  add column in_progress boolean not null default false;

-- preservar el comportamiento actual: los kinds que ya salían en Progreso quedan activados
update public.forms set in_progress = true
  where kind in ('checkin', 'pre_optimizacion', 'pre_renovacion');
