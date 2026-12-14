-- App nativa — branding sin Host
--
-- En web el tenant sale del subdominio (`landing_by_host`). Una app móvil única NO tiene
-- Host: el account viaja en el claim que `custom_access_token_hook` mete en el JWT (que ya
-- cubre a los clientes, no solo al staff — ver 20260722000700_accounts.sql:66), y la marca
-- hay que resolverla a partir de ahí. Estas funciones son esa vía.
--
-- La cadena de fallbacks replica la de `src/lib/branding.ts:32-37`:
--     name  = landing_config.data.brand.name -> accounts.name       -> 'enuno'
--     logo  = landing_config.data.brand.logo -> accounts.logo_url   -> null
--     color = accounts.primary_color                                -> '#326cf5'
-- Ese orden importa: `provision_account` no rellena `accounts.logo_url` ni
-- `primary_color` (20260722000711_provisioning.sql:35-36), así que en la práctica el
-- branding real vive en `landing_config.data.brand`, que es lo que escribe
-- `src/components/branding-form.tsx:51`.
--
-- Duplicidad consciente y temporal: la misma cadena existe hoy en TypeScript. La intención
-- es que `getBranding()` pase a llamar a `branding_by_host()` en cuanto esta migración esté
-- aplicada en producción, y entonces quede una sola implementación. Hasta ese momento, si
-- tocas una, toca la otra.

-- Resuelve la marca ya compuesta (no devuelve config ni stories: para eso está landing_by_host)
create function public.branding_for_account(p_account uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with acc as (
    select id, name, logo_url, primary_color
    from public.accounts
    where id = p_account and status = 'active'
  ), cfg as (
    select data from public.landing_config where account_id = p_account
  )
  select case when (select id from acc) is null then null else jsonb_build_object(
    'account_id', (select id from acc),
    'name',  coalesce(nullif((select data->'brand'->>'name' from cfg), ''),
                      nullif((select name from acc), ''),
                      'enuno'),
    'logo',  coalesce(nullif((select data->'brand'->>'logo' from cfg), ''),
                      nullif((select logo_url from acc), '')),
    'color', coalesce(nullif((select primary_color from acc), ''),
                      '#326cf5')
  ) end
$$;
grant execute on function public.branding_for_account(uuid) to anon, authenticated;

-- La que usa la app nativa: sin argumentos, resuelve por el account del JWT.
-- Devuelve null si el usuario todavía no tiene account (cliente sin ficha enlazada),
-- que es justo la señal para pintar la marca genérica y pedirle que hable con su coach.
create function public.my_branding()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select public.branding_for_account(public.current_account_id())
$$;
grant execute on function public.my_branding() to authenticated;

-- Equivalente por host, para que la web comparta exactamente la misma lógica cuando
-- getBranding() migre a esta vía.
create function public.branding_by_host(p_host text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select public.branding_for_account(public.account_by_host(p_host))
$$;
grant execute on function public.branding_by_host(text) to anon, authenticated;
