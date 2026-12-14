-- Pestana propia para la configuracion de landings (antes dentro de
-- Biblioteca/Entrenamiento). Solo admin: es el unico rol que puede editar
-- landing_config (policy "landing: admin edita").
insert into public.role_tabs (role, tab_key, label, position, visible)
values ('admin', 'landings', 'Landings', 16, true)
on conflict (role, tab_key) do nothing;
