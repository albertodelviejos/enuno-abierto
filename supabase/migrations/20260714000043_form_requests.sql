-- Links de formulario por cliente (estilo Google Forms): el id de la fila es
-- el token del link público /f/<id>. La página pública y el envío usan el
-- service role; el equipo gestiona sus peticiones vía RLS.
create table public.form_requests (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.forms (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  created_at timestamptz not null default now(),
  submitted_at timestamptz
);
create index form_requests_client on public.form_requests (client_id);

alter table public.form_requests enable row level security;

create policy "form_requests: coach de su cliente" on public.form_requests
  for all to authenticated
  using (public.can_manage_client(client_id))
  with check (public.can_manage_client(client_id));
