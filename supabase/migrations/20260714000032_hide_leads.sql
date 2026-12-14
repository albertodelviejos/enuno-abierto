-- Ocultar Leads del menú (todos los roles). Se reactiva con visible = true.
update public.role_tabs set visible = false where tab_key = 'leads';
