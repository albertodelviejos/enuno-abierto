-- Multi-tenant Fase 1 — Frontera de tenant (RLS) + auto-stamp
-- Añade a cada tabla con account_id (excepto los catálogos globales exercises/foods, que
-- ya tienen su propia policy "base o propios" en la migración 702):
--   1. una policy AS RESTRICTIVE que se AND-ea con TODAS las policies existentes
--      (permissive, combinadas con OR) → frontera dura de tenant sin reescribir ninguna.
--   2. el trigger set_account_id (auto-rellena account_id con el tenant del actor en insert),
--      excepto en profiles (el account de un staff viene de su invitación, no del actor).
--
-- Deliberadamente NO se hace aquí:
--   - FORCE RLS: no aporta contra los RPCs security definer (son propiedad de postgres,
--     superusuario → saltan RLS SIEMPRE, con o sin FORCE). El control real de esos RPCs es
--     el filtrado explícito por account_id → migración 704 (audit).
--   - NOT NULL en account_id: se difiere a una migración final tras el ETL. Un account_id
--     nulo transitorio es invisible por estas policies (null nunca = uuid), así que es
--     fail-safe, no una fuga.

-- Conversión IN-PLACE (solo si ya hay un negocio con datos, p.ej. la instancia principal):
-- crea el account #1 y estampa account_id en TODO lo existente ANTES de que las policies
-- restrictive oculten nada y antes de los NOT NULL. En un pool nuevo (sin datos) es no-op,
-- así que la MISMA cadena sirve para pool fresco y para convertir prod in-place. Los
-- catálogos globales (exercises/foods/message_templates/metric_defs/achievement_defs) se
-- dejan como base compartida (account_id null), visible por todos los accounts.
do $$
declare
  v_account uuid;
  t text;
begin
  if (exists (select 1 from public.clients) or exists (select 1 from public.profiles))
     and not exists (select 1 from public.accounts) then
    insert into public.accounts (name, slug, custom_domain)
    values ('EnUno', 'enuno', 'enuno.app')
    returning id into v_account;

    for t in
      select table_name from information_schema.columns
      where table_schema = 'public' and column_name = 'account_id'
        and table_name not in (
          'accounts', 'exercises', 'foods',
          'message_templates', 'metric_defs', 'achievement_defs'
        )
    loop
      execute format(
        'update public.%I set account_id = %L where account_id is null', t, v_account
      );
    end loop;
  end if;
end $$;

do $$
declare
  t text;
begin
  for t in
    select table_name
    from information_schema.columns
    where table_schema = 'public'
      and column_name = 'account_id'
      and table_name not in ('exercises', 'foods')   -- globales: policy propia en 702
  loop
    execute format(
      'create policy tenant_isolation on public.%I '
      || 'as restrictive for all to authenticated '
      || 'using (account_id = public.current_account_id())',
      t
    );

    if t <> 'profiles' then
      execute format(
        'create trigger set_account_id before insert on public.%I '
        || 'for each row execute function public.set_account_id_default()',
        t
      );
    end if;
  end loop;
end $$;
