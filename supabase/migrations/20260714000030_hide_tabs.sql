-- Ocultar temporalmente Contenido, Tareas y Comunidad del menú (todos los
-- roles). Se reactivan con visible = true; las rutas siguen existiendo.
update public.role_tabs set visible = false
  where tab_key in ('contenido', 'tareas', 'comunidad');
