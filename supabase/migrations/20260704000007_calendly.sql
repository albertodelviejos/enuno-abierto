-- Calendly: mapear el email del host de la reserva a un miembro del equipo

create function public.profile_id_by_email(p_email text)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select p.id
  from auth.users u
  join public.profiles p on p.id = u.id
  where lower(u.email) = lower(p_email)
  limit 1;
$$;

-- solo lo usa el servidor (service role); sin grant a anon/authenticated
revoke execute on function public.profile_id_by_email from anon, authenticated;
