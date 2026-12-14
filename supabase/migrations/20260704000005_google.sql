-- CRM-02: tokens de Google por usuario (cada closer conecta su calendario)

create table public.google_tokens (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  email text not null default '',
  refresh_token text not null,
  access_token text not null default '',
  expires_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.google_tokens enable row level security;

-- Solo el dueño ve su conexión; los tokens se usan desde el servidor (service role)
create policy "google_tokens: cada uno la suya" on public.google_tokens
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- La reserva pública pasa ahora por /api/agenda/book (valida también Google free/busy);
-- se cierra la puerta directa para evitar dobles reservas
revoke execute on function public.book_slot from anon;
revoke execute on function public.available_slots from anon;
