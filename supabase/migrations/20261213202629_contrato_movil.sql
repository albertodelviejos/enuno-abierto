-- Contrato con la app móvil: versión mínima (kill switch) — docs/AUDITORIA-2026-12-13.md A5
--
-- Aplicada en producción el 13-dic-2026, 20:26 UTC. Solo añade: no toca ninguna tabla, RPC ni permiso que use la app Flutter
-- (../enuno-app). Su test está en supabase/tests/09_contrato_movil_test.sql.
--
-- Para qué: una versión de la app que se queda en los móviles no se puede retirar (la
-- revisión de tienda tarda días). Con esta tabla, si un cambio de backend deja a una
-- versión vieja sin funcionar, se sube min_supported y esa versión enseña «actualiza la
-- app» en vez de fallar a medias. La app tiene que leerla ANTES del login, por eso la
-- lee anon.
--
-- Por qué una tabla y no una RPC security definer para anon: así no crece la lista de
-- funciones que anon puede ejecutar (test 05) y la lectura queda bajo RLS como el resto.
-- Es una tabla GLOBAL (sin account_id): la versión de la app es la misma para todos los
-- negocios. El meta-test 00 solo mira las tablas con account_id, así que no le afecta.
--
-- Uso desde la app (pendiente, en ../enuno-app):
--   supabase.from('app_versions').select('min_supported, latest').eq('platform', 'ios')
-- y comparar con la versión instalada (x.y.z, sin el +build). Si la consulta falla —sin
-- red—, la app tiene que seguir: el kill switch no puede dejar a nadie fuera por cobertura.
--
-- Cómo se usa (SQL editor o service role; por la API nadie puede escribir):
--   update public.app_versions set min_supported = '1.2.0' where platform = 'android';
-- El check impide subir min_supported por encima de latest: eso dejaría fuera a todo el
-- mundo sin ninguna versión a la que actualizar.
--
-- Comprobar después de aplicar (solo lectura):
--   select * from public.app_versions;   → ios y android con min_supported 0.0.0

create table public.app_versions (
  platform text primary key check (platform in ('ios', 'android')),
  -- por debajo de esta versión, la app pide actualizar y no deja seguir
  min_supported text not null default '0.0.0' check (min_supported ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
  -- la última publicada en la tienda: por debajo, la app puede sugerir actualizar
  latest text not null default '0.0.0' check (latest ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
  updated_at timestamptz not null default now(),
  -- comparación numérica por componentes: '1.10.0' > '1.9.0', que como texto saldría al revés
  constraint app_versions_min_no_supera_latest
    check (string_to_array(min_supported, '.')::int[] <= string_to_array(latest, '.')::int[])
);

comment on table public.app_versions is
  'Versión mínima y última de la app móvil por plataforma. La lee anon antes del login (kill switch).';

alter table public.app_versions enable row level security;

-- Solo lectura por la API. Sin policies de escritura: se cambia con SQL o service role.
create policy "app_versions: todos leen" on public.app_versions
  for select to anon, authenticated
  using (true);

revoke all on table public.app_versions from anon, authenticated;
grant select on table public.app_versions to anon, authenticated;
grant all on table public.app_versions to service_role;

-- updated_at lo pone el servidor, para saber cuándo se tocó el interruptor por última vez.
create function public.app_versions_touch()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Función de trigger: nadie la llama como RPC (mismo criterio que la fase 1 de seguridad).
revoke all on function public.app_versions_touch() from public, anon, authenticated;

create trigger app_versions_touch
  before update on public.app_versions
  for each row execute function public.app_versions_touch();

-- Semilla: min_supported 0.0.0 no bloquea a nadie. latest = la versión de pubspec.yaml de
-- ../enuno-app (1.0.0+2) el día que se escribe esto.
insert into public.app_versions (platform, min_supported, latest) values
  ('ios', '0.0.0', '1.0.0'),
  ('android', '0.0.0', '1.0.0')
on conflict (platform) do nothing;
