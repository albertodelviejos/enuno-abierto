-- Fase 1 paridad coaching (LIB): metadatos del ejercicio para el creador de
-- rutinas — vídeo ya existe (video_url); se añade técnica, notas, grupo
-- muscular y material. Texto libre con default '' como el resto de la tabla.

alter table public.exercises
  add column muscle_group text not null default '',
  add column equipment text not null default '',
  add column technique text not null default '',
  add column notes text not null default '';
