-- Fase 1 paridad coaching (RUT): plantillas de rutina reutilizables.
--
-- blocks reutiliza el formato jsonb de program_sessions/client_sessions y lo
-- extiende de forma retrocompatible (assign_program copia el jsonb tal cual,
-- así que las sesiones materializadas conservan la prescripción completa):
-- [{
--   name: text,                  -- nombre del bloque
--   content: text,               -- modo simple: texto libre
--   exercise_ids: [bigint],      -- modo simple: chips de ejercicios
--   kind: 'normal' | 'superserie' | 'circuito',
--   rounds: int,                 -- rondas (superserie/circuito)
--   rest_seconds: int,           -- descanso entre rondas/bloques
--   exercises: [{                -- modo detallado: prescripción por ejercicio
--     exercise_id: bigint,
--     notes: text,
--     sets: [{                   -- series objetivo; texto libre para admitir
--       reps: text,              --   rangos ("8-10", "AMRAP")
--       weight: text,            --   "60 kg", "70 %", "RIR 2"…
--       rpe: text,
--       tempo: text,             --   "3010"
--       rest: text,              --   "90 s"
--       notes: text
--     }]
--   }]
-- }]

create table public.routine_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  tags text not null default '',
  blocks jsonb not null default '[]',
  created_at timestamptz not null default now()
);

alter table public.routine_templates enable row level security;

create policy "routine_templates: equipo lee" on public.routine_templates
  for select to authenticated using (true);
create policy "routine_templates: coach y admin gestionan" on public.routine_templates
  for all to authenticated
  using (public.my_role() in ('admin', 'coach'))
  with check (public.my_role() in ('admin', 'coach'));
