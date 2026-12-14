-- Multi-tenant Fase 1 — Booking público / landing por host (categoría E)
-- Sin JWT (anon), el account no puede salir del token: se resuelve del Host (subdominio
-- <slug>.enuno.app o custom_domain). Funciones security definer callable por anon que
-- toman el host o el account explícito. Reemplaza available_slots (ahora requiere account)
-- y retira book_slot (no lo usaba la app: /api/agenda/book hace inserts inline).

-- account por host (subdominio o dominio propio); prioriza el dominio exacto
create function public.account_by_host(p_host text)
returns uuid language sql stable security definer set search_path = ''
as $$
  select id from public.accounts
  where status = 'active'
    and (custom_domain = p_host or slug = split_part(p_host, '.', 1))
  order by (custom_domain = p_host) desc
  limit 1
$$;
grant execute on function public.account_by_host(text) to anon, authenticated;

-- landing pública (branding + config + casos) por host, en una sola llamada anon
-- (la RLS restrictive bloquea el read directo de landing_config/success_stories sin JWT)
create function public.landing_by_host(p_host text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with acc as (
    select * from public.accounts
    where status = 'active'
      and (custom_domain = p_host or slug = split_part(p_host, '.', 1))
    order by (custom_domain = p_host) desc
    limit 1
  )
  select case when (select id from acc) is null then null else jsonb_build_object(
    'account_id', (select id from acc),
    'name', (select name from acc),
    'logo_url', (select logo_url from acc),
    'primary_color', (select primary_color from acc),
    'config', coalesce(
      (select data from public.landing_config where account_id = (select id from acc)),
      '{}'::jsonb),
    'stories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'problem', s.problem,
        'video_url', s.video_url, 'notes', s.notes) order by s.created_at)
      from public.success_stories s where s.account_id = (select id from acc)
    ), '[]'::jsonb)
  ) end
$$;
grant execute on function public.landing_by_host(text) to anon, authenticated;

-- available_slots ahora por account (los horarios y citas se filtran al tenant del landing)
drop function if exists public.available_slots(int);
create function public.available_slots(p_account uuid, days_ahead int default 14)
returns table (starts_at timestamptz, closer_id uuid)
language sql stable security definer set search_path = ''
as $$
  with slots as (
    select
      ((d::date + cs.start_time + make_interval(mins => n::int * cs.slot_minutes))
        at time zone 'Europe/Madrid') as starts_at,
      cs.closer_id
    from public.closer_schedules cs
    cross join generate_series(current_date, current_date + days_ahead, interval '1 day') d
    cross join lateral generate_series(
      0,
      (extract(epoch from (cs.end_time - cs.start_time)) / 60 / cs.slot_minutes)::int - 1
    ) n
    where extract(dow from d) = cs.weekday
      and cs.account_id = p_account
  )
  select s.starts_at, s.closer_id
  from slots s
  where s.starts_at > now() + interval '2 hours'
    and not exists (
      select 1 from public.appointments a
      where a.closer_id = s.closer_id
        and a.starts_at = s.starts_at
        and a.status <> 'cancelada'
        and a.account_id = p_account
    )
  order by s.starts_at
$$;
grant execute on function public.available_slots(uuid, int) to anon;

-- book_slot no lo usa la app (la reserva la hace /api/agenda/book inline con service_role);
-- se retira para no dejar un RPC de escritura anon sin scope de account.
drop function if exists
  public.book_slot(text, text, text, text, jsonb, timestamptz);
