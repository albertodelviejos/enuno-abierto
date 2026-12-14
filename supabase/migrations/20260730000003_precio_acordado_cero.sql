-- El precio acordado con un cliente puede ser 0.
--
-- El check exigía > 0, y eso deja fuera estados reales: un cliente de cortesía, un
-- intercambio, o —el caso que lo destapó— clientes importados de otra herramienta de los
-- que no consta el importe. Sin poder decir "0", la única alternativa al fusionar sus
-- planes era que heredasen el precio del plan y apareciese una deuda que nadie acordó
-- (49 clientes × 1.397 € de deuda inventada, con su dunning detrás).
--
-- 0 y null significan cosas distintas y ambas hacen falta: null = "cobra lo que diga el
-- plan"; 0 = "con este cliente se acordó que no paga". paymentTracking ya lo resuelve
-- bien porque usa ?? y no ||, así que el cero se respeta en vez de caer al precio del plan.

alter table public.clients
  drop constraint clients_agreed_price_check;

alter table public.clients
  add constraint clients_agreed_price_check check (agreed_price >= 0);
