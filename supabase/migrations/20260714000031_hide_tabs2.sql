-- Ocultar Llamadas, Biblioteca, Cuadro de mandos, Finanzas, Recursos y
-- Reuniones del menú (todos los roles). Se reactivan con visible = true.
update public.role_tabs set visible = false
  where tab_key in ('llamadas', 'biblioteca', 'cuadro-mandos', 'finanzas', 'recursos', 'reuniones');
