-- Satisfacción en dos dimensiones: la nota existente (rating) es la del
-- programa; coach_rating es la del coach. Ambas se recogen con un formulario
-- de satisfacción (campos vinculados) y el coach las confirma al completar
-- el punto.
alter table public.client_checkins
  add column coach_rating int check (coach_rating between 1 and 10);

-- Formulario de satisfacción de serie, con los vínculos ya configurados
insert into public.forms (name, kind, fields)
select 'Satisfacción', 'custom', '[
  {"key":"satisfaccion_programa","label":"Del 1 al 10, ¿cómo de satisfecho estás con el programa?","type":"scale","required":true,"map":{"target":"rating"}},
  {"key":"satisfaccion_coach","label":"Del 1 al 10, ¿cómo de satisfecho estás con tu coach?","type":"scale","required":true,"map":{"target":"rating_coach"}},
  {"key":"que_mejorar","label":"¿Qué podríamos mejorar?","type":"textarea","required":false}
]'::jsonb
where not exists (select 1 from public.forms where name = 'Satisfacción');
