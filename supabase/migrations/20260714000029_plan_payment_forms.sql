-- Un programa nace sin formas de pago: el pago completo (price) deja de ser
-- obligatorio y se configura después, igual que el fraccionado. La oferta
-- sigue colgando del pago completo.
alter table public.plans alter column price drop not null;
alter table public.plans add constraint plans_offer_requires_price
  check (offer_price is null or price is not null);
