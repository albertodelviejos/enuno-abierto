-- Reglas de IA por ámbito.
-- Hasta ahora ai_rules solo alimentaba los prompts de contenido (guiones).
-- El módulo de nutrición pasa a tener sus propias reglas, editables por el
-- coach, para que el plan salga con la filosofía de su marca y no con la
-- del prompt que venía escrito a fuego en el código.
-- Las reglas existentes son todas de contenido: el default las respeta.
alter table public.ai_rules
  add column scope text not null default 'contenido'
    check (scope in ('contenido', 'nutricion'));

create index ai_rules_scope on public.ai_rules (scope, active);

-- Los briefs viven como claves sueltas dentro de landing_config.data. Ahora hay
-- más de un panel escribiendo ahí (marca y nutrición), y el patrón de leer el
-- jsonb entero y reescribirlo pisa la clave del otro. Esto toca una sola clave.
-- security invoker: manda la RLS de landing_config, y el update sin where
-- alcanza solo la fila del account propio.
create or replace function public.set_landing_data_key(p_key text, p_value text)
returns void
language sql
security invoker
as $$
  update public.landing_config
  set data = jsonb_set(coalesce(data, '{}'::jsonb), array[p_key], to_jsonb(p_value), true);
$$;

grant execute on function public.set_landing_data_key(text, text) to authenticated;
