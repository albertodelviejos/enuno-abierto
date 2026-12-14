-- PAY: links de pago y registro de pagos

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads (id) on delete set null,
  program text not null,
  months int not null default 1 check (months between 1 and 36),
  amount numeric(10, 2) not null check (amount > 0),
  stripe_payment_link text not null default '',
  stripe_url text not null default '',
  status text not null default 'pendiente', -- pendiente | pagado
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index payments_lead on public.payments (lead_id);

alter table public.payments enable row level security;

create policy "payments: equipo comercial gestiona" on public.payments
  for all to authenticated
  using (public.my_role() in ('admin', 'comercial'))
  with check (public.my_role() in ('admin', 'comercial'));

insert into public.message_templates (context, label, body) values
  ('pago', 'Enviar link de pago', 'Hola {{lead.nombre}} 👋 Como hemos hablado, aquí tienes tu enlace para el programa {{pago.programa}} de {{pago.meses}} meses: {{pago.link}} — Cualquier duda me escribes por aquí. ¡Vamos a por ello! 💪');
