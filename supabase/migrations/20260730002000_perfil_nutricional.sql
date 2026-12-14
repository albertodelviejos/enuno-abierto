-- Perfil nutricional del cliente.
-- Hasta ahora el coach tecleaba objetivo, kcal, alergias y gustos a mano en
-- CADA generación de plan, y si no daba kcal la IA se las inventaba. Estos
-- datos son estables (no cambian de un plan a otro), así que viven en la ficha
-- y el cálculo de calorías pasa a hacerse en código, no en el modelo.
--
-- El peso NO va aquí a propósito: ya tiene serie temporal en client_metrics
-- ('Peso corporal'), y duplicarlo garantiza que las dos copias se separen.
alter table public.clients
  add column sex text check (sex in ('hombre', 'mujer')),
  add column birth_date date,
  add column height_cm numeric(5, 1) check (height_cm > 0 and height_cm < 260),
  add column activity_level text check (
    activity_level in ('sedentario', 'ligero', 'moderado', 'alto', 'muy_alto')
  ),
  add column food_restrictions text not null default '',
  add column food_preferences text not null default '';

comment on column public.clients.food_restrictions is
  'Alergias e intolerancias. Restricción dura: un plan nunca puede saltársela.';
comment on column public.clients.food_preferences is
  'Gustos y preferencias. Orientan el plan, no lo restringen.';
