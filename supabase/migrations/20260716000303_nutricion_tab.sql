-- Fase 3: pestaña Nutrición (editor de planes nutricionales) en el panel,
-- para coach (tras Mensajes) y admin (tras Formularios). Nav data-driven.

update public.role_tabs set position = position + 1
  where role = 'coach' and position >= 3 and position < 90;
insert into public.role_tabs (role, tab_key, label, position)
  values ('coach', 'nutricion', 'Nutrición', 3);

update public.role_tabs set position = position + 1
  where role = 'admin' and position >= 6 and position < 90;
insert into public.role_tabs (role, tab_key, label, position)
  values ('admin', 'nutricion', 'Nutrición', 6);
