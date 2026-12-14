-- Pestaña propia "Formularios" para admin: el constructor vivía en
-- Biblioteca, que está oculta del menú.
update public.role_tabs set position = position + 1
  where role = 'admin' and position >= 5 and position < 90;
insert into public.role_tabs (role, tab_key, label, position)
  values ('admin', 'formularios', 'Formularios', 5);
