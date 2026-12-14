-- Integración Calendly: clave de firma del webhook y estado de conexión.
-- Sin policies a propósito: solo el service role lee/escribe (la clave es secreta
-- y landing_config no sirve porque es de lectura pública).

create table public.calendly_settings (
  id int primary key default 1 check (id = 1),
  signing_key text not null,
  organization text not null default '',
  connected_email text not null default '',
  created_at timestamptz not null default now()
);

alter table public.calendly_settings enable row level security;
