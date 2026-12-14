-- Fase 5 (RET-02): dunning de impagos de suscripción.
--
-- El webhook de Stripe registra cada invoice.payment_failed aquí y marca
-- payment_failed_at en el cliente (badge de impago en ficha y señal de
-- riesgo). Un invoice.paid posterior resuelve los fallos abiertos y limpia
-- la marca. Escribe solo el webhook (service role); el equipo consulta.

alter table public.clients add column payment_failed_at timestamptz;

create table public.payment_failures (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  stripe_invoice_id text not null,
  attempt int not null default 1,
  amount numeric(10, 2),
  hosted_invoice_url text not null default '',
  next_retry_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  -- idempotencia: Stripe puede reenviar el mismo evento
  unique (stripe_invoice_id, attempt)
);

create index payment_failures_client on public.payment_failures (client_id, created_at desc);

alter table public.payment_failures enable row level security;

create policy "payment_failures: gestión ve todos" on public.payment_failures
  for select to authenticated
  using (public.my_role() in ('admin', 'comercial'));

create policy "payment_failures: coach los de sus clientes" on public.payment_failures
  for select to authenticated
  using (public.can_manage_client(client_id));
