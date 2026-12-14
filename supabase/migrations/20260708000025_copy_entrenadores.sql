-- Adaptación del copy a entrenadores personales (antes fisioterapia)

update public.message_templates
set body = 'Buenas {{lead.nombre}} 👋 Me ha recordado mucho tu situación a la de {{caso.nombre}}, que empezó igual que tú y consiguió {{caso.problema}}. Mira su historia: {{caso.video}} — Nos vemos muy pronto 💪'
where context = 'caso_exito';

update public.landing_config
set data = jsonb_set(
  data,
  '{subheadline}',
  '"Cuéntanos tu objetivo y elige el hueco que mejor te venga. La llamada es por videoconferencia y dura unos 45 minutos."'
)
where id = 1;
