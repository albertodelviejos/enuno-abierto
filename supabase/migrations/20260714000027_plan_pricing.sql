-- Programas (plans): oferta y pago fraccionado + relación real programa↔cliente.
-- offer_price: precio rebajado que sustituye al normal mientras esté informado.
-- installments/installment_amount: nº de plazos y su importe (van en pareja).
alter table public.plans
  add column offer_price numeric(10, 2) check (offer_price > 0),
  add column installments int check (installments between 2 and 36),
  add column installment_amount numeric(10, 2) check (installment_amount > 0),
  add constraint plans_installments_pair
    check ((installments is null) = (installment_amount is null));

-- El pago registra qué programa y modalidad se vendió; el webhook lo propaga al cliente.
alter table public.payments
  add column plan_id uuid references public.plans (id) on delete set null,
  add column payment_mode text not null default 'completo'
    check (payment_mode in ('completo', 'fraccionado'));

-- Asignación real: FK al programa + modalidad elegida. Se mantiene clients.program
-- (texto) como nombre denormalizado para mostrar y por compatibilidad.
alter table public.clients
  add column plan_id uuid references public.plans (id) on delete set null,
  add column payment_mode text
    check (payment_mode in ('completo', 'fraccionado'));

-- Backfill: enlazar clientes existentes por nombre de programa.
update public.clients c
set plan_id = p.id
from public.plans p
where c.program = p.name and c.plan_id is null;
