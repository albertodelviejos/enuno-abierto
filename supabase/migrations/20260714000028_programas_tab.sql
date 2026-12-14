-- Programas (catálogo comercial) pasa de /clientes/programas a pestaña propia
-- /programas en el menú lateral, para admin y comercial.
update public.role_tabs set position = position + 1
  where role = 'admin' and position >= 4 and position < 90;
insert into public.role_tabs (role, tab_key, label, position)
  values ('admin', 'programas', 'Programas', 4);

update public.role_tabs set position = position + 1
  where role = 'comercial' and position >= 3 and position < 90;
insert into public.role_tabs (role, tab_key, label, position)
  values ('comercial', 'programas', 'Programas', 3);
