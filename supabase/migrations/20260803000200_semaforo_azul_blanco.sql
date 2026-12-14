-- Dos colores más: azul «Transformación top» y blanco «No empezó».
--
-- Salen de cómo puntúan de verdad los coaches en su revisión mensual, que usa seis
-- categorías y no cuatro. Las dos que faltaban no son matices del verde ni del gris:
--
--   · AZUL es mejor que verde. Verde es "va bien"; azul es el caso que enseñas, el
--     testimonio, la transformación que justifica el precio. Meterlo en verde borra
--     justo la información por la que se hace la revisión.
--   · BLANCO no es gris. Gris significa "no sé, faltan datos" y es un problema del
--     sistema; blanco significa "aún no ha empezado" y es una respuesta completa. Un
--     cliente recién firmado sin sesiones no está sin datos: está sin empezar, y
--     mezclarlos hace que el gris —que ya es el 96 % de la cuenta— tape a los que sí
--     habría que mirar.
--
-- Hoy ningún eje calcula azul ni blanco: ambos llegan por health_override. El orden se
-- deja bien puesto igualmente para que la función no mienta si algún día se calculan.

alter table public.clients
  drop constraint clients_health_level_check,
  add constraint clients_health_level_check
    check (health_level in ('azul', 'verde', 'ambar', 'rojo', 'blanco', 'gris'));

alter table public.clients
  drop constraint clients_health_override_check,
  add constraint clients_health_override_check
    check (health_override in ('azul', 'verde', 'ambar', 'rojo', 'blanco'));

-- El peor de los ejes, con azul por encima de verde. La regla asimétrica se mantiene
-- intacta: un solo eje malo basta para avisar, pero para tranquilizar hacen falta dos
-- ejes buenos (verdes o azules) — si no, un único dato bueno certificaría como sano a
-- alguien de quien no sabemos nada. Blanco no aparece aquí: no es una nota de ningún
-- eje, es el estado de quien todavía no ha empezado.
create or replace function public.worst_health_level(levels text[])
returns text language sql immutable as $$
  with l as (select unnest(levels) as x)
  select case
    when (select count(*) from l where x = 'rojo') > 0 then 'rojo'
    when (select count(*) from l where x = 'ambar') > 0 then 'ambar'
    when (select count(*) from l where x in ('verde', 'azul')) >= 2 then
      case when (select count(*) from l where x = 'azul') >= 2 then 'azul' else 'verde' end
    else 'gris'
  end;
$$;
