-- Biblioteca vuelve a ser visible: desde la fase 1 del plan Harbiz aloja
-- las rutinas y la creacion de ejercicios (se oculto en hide_tabs cuando
-- solo contenia programas, que ya tienen pestana propia).
update public.role_tabs
   set visible = true
 where tab_key = 'biblioteca'
   and role in ('admin', 'coach');
