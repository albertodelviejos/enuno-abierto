-- Cobro automático del fraccionado con Stripe Subscriptions: el cliente
-- guarda su suscripción activa y cada cobro (invoice) se registra una sola
-- vez gracias al unique.
alter table public.clients add column stripe_subscription_id text;
alter table public.payments add column stripe_invoice_id text unique;
