-- Fase 4: pestaña Reservas en el panel (nav data-driven), tras Nutrición,
-- para coach y admin. Mismo patrón de desplazamiento que 20260716000303.

update public.role_tabs set position = position + 1
  where role = 'coach' and position >= 4 and position < 90;
insert into public.role_tabs (role, tab_key, label, position)
  values ('coach', 'reservas', 'Reservas', 4);

update public.role_tabs set position = position + 1
  where role = 'admin' and position >= 7 and position < 90;
insert into public.role_tabs (role, tab_key, label, position)
  values ('admin', 'reservas', 'Reservas', 7);
