-- El verde tiene que ganarse con más de una señal.
--
-- Con la primera versión, "el peor de los tres ejes ignorando los grises"
-- dejaba que un cliente saliera VERDE teniendo dos ejes en gris: bastaba una
-- nota de satisfacción buena para certificar como sano a alguien de quien no
-- sabemos si entrena. En los datos reales eso no era un caso raro — era la
-- norma: 25 de los 27 clientes que no salían grises eran verdes solo por la
-- nota.
--
-- La regla pasa a ser asimétrica, que es como se comporta un semáforo útil:
--   · un solo eje MALO basta para avisar (rojo o ámbar son accionables tal cual)
--   · un solo eje BUENO no basta para tranquilizar → se queda en gris
--
-- Solo cambia el helper, así que la próxima pasada del cron reetiqueta a todos.

create or replace function public.worst_health_level(levels text[])
returns text language sql immutable as $$
  with l as (select unnest(levels) as x)
  select case
    when (select count(*) from l where x = 'rojo') > 0 then 'rojo'
    when (select count(*) from l where x = 'ambar') > 0 then 'ambar'
    when (select count(*) from l where x = 'verde') >= 2 then 'verde'
    else 'gris'
  end;
$$;
