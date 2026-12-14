-- "Formulario" como tipo de punto de la estructura del programa, con su
-- formulario asociado. La petición (link público) y la respuesta quedan
-- ligadas al punto; el coach revisa y confirma (no se aplica nada solo).
alter table public.plan_checkpoints drop constraint plan_checkpoints_kind_check;
alter table public.plan_checkpoints add constraint plan_checkpoints_kind_check
  check (kind in ('control', 'control_bloque', 'llamada', 'renovacion', 'final', 'formulario'));

-- cascade: un punto formulario sin formulario no significa nada; al borrar
-- el formulario desaparece también de las estructuras (con aviso en la UI)
alter table public.plan_checkpoints
  add column form_id uuid references public.forms (id) on delete cascade;
alter table public.plan_checkpoints add constraint plan_checkpoints_form_pair
  check (kind <> 'formulario' or form_id is not null);

alter table public.form_requests
  add column checkpoint_id uuid references public.plan_checkpoints (id) on delete set null;
alter table public.form_submissions
  add column request_id uuid references public.form_requests (id) on delete set null;

-- una petición viva por (cliente, punto); re-pedir = anular + pedir
create unique index form_requests_checkpoint_unique
  on public.form_requests (client_id, checkpoint_id)
  where checkpoint_id is not null;
