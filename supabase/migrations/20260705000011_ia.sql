-- IA1: anamnesis generada por IA en la ficha del cliente y resumen IA en el lead
alter table public.patients add column anamnesis text not null default '';
alter table public.leads add column ia_summary text not null default '';
