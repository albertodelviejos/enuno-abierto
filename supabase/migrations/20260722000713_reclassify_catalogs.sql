-- Multi-tenant Fase 1 — Reclasificación de catálogos con seed compartido
-- message_templates / metric_defs / achievement_defs tienen filas seed (defaults del
-- producto) que deben ser globales, no de un tenant. achievement_defs además tiene PK de
-- texto (slug) que no puede repetirse entre accounts. Se tratan como exercises/foods:
-- null = base compartida (visible por todos), account_id = personalización del coach.
-- Se retira su policy restrictive tenant_isolation (ocultaba las filas globales) y las
-- policies previas (varias leían con using(true) = fuga cross-tenant); se ponen
-- "lee base o propios" / "gestiona los propios". El trigger de auto-stamp (703) se mantiene.

-- Drop robusto de TODAS las policies de estas tablas (evolucionaron en varias migraciones)
do $$
declare
  pol record;
begin
  for pol in
    select policyname, tablename from pg_policies
    where schemaname = 'public'
      and tablename in ('message_templates', 'metric_defs', 'achievement_defs')
  loop
    execute format('drop policy %I on public.%I', pol.policyname, pol.tablename);
  end loop;
end $$;

-- message_templates: CRM/outreach → solo equipo lee (base + propias); gestiona admin/comercial
create policy "message_templates: lee base o propias" on public.message_templates
  for select to authenticated
  using (public.my_role() is not null
         and (account_id is null or account_id = public.current_account_id()));
create policy "message_templates: gestiona las propias" on public.message_templates
  for all to authenticated
  using (public.my_role() in ('admin', 'comercial')
         and account_id = public.current_account_id())
  with check (public.my_role() in ('admin', 'comercial')
         and account_id = public.current_account_id());

-- metric_defs: el cliente los lee para sus gráficas → base o propios; gestiona admin/coach
create policy "metric_defs: lee base o propios" on public.metric_defs
  for select to authenticated
  using (account_id is null or account_id = public.current_account_id());
create policy "metric_defs: gestiona los propios" on public.metric_defs
  for all to authenticated
  using (public.my_role() in ('admin', 'coach')
         and account_id = public.current_account_id())
  with check (public.my_role() in ('admin', 'coach')
         and account_id = public.current_account_id());

-- achievement_defs: catálogo de sistema (sobre todo global); el cliente los lee
create policy "achievement_defs: lee base o propios" on public.achievement_defs
  for select to authenticated
  using (account_id is null or account_id = public.current_account_id());
create policy "achievement_defs: gestiona los propios" on public.achievement_defs
  for all to authenticated
  using (public.my_role() = 'admin' and account_id = public.current_account_id())
  with check (public.my_role() = 'admin' and account_id = public.current_account_id());
