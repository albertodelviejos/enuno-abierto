-- Una modalidad de pago puede ser de un solo pago.
--
-- plan_payment_options nació para fraccionar (de ahí el check installments >= 2), pero
-- el mismo producto se vende a distintos precios según el caso: el alta a un precio y la
-- renovación a otro. Sin poder expresar "un pago de 1.197", la única salida era duplicar
-- el plan entero —"Programa X" y "Renovación X"—, que es justo lo que ensucia el
-- catálogo, parte las métricas y obliga a mantener dos veces los mismos hitos.
--
-- Con installments = 1 una modalidad pasa a ser una variante de precio del plan, que es
-- lo que de verdad es. No afecta a las filas existentes: todas tienen 2 o más.

alter table public.plan_payment_options
  drop constraint plan_payment_options_installments_check;

alter table public.plan_payment_options
  add constraint plan_payment_options_installments_check
  check (installments >= 1 and installments <= 36);
