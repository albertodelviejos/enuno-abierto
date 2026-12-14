-- Ocultar el apartado de Reservas (panel). La funcionalidad queda intacta
-- (tablas, RPCs, rutas y cron); para reactivarla: visible = true y restaurar
-- la pestana en mi-nav.tsx.
update public.role_tabs
   set visible = false
 where tab_key = 'reservas';
