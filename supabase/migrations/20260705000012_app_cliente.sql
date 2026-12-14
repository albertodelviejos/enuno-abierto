-- P2 APP: app del cliente — usuarios de auth enlazados a su ficha de paciente

alter table public.patients
  add column user_id uuid unique references auth.users (id) on delete set null;

create function public.my_patient_id()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select id from public.patients where user_id = auth.uid()
$$;

-- Nuevo usuario: si su email es de un paciente sin usuario, se enlaza como
-- cliente (sin perfil de equipo). Si no, comportamiento de equipo de siempre.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.patients set user_id = new.id
  where lower(email) = lower(new.email) and user_id is null;
  if found then
    return new;
  end if;
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    case
      when not exists (select 1 from public.profiles) then 'admin'::public.app_role
      else 'coach'::public.app_role
    end
  );
  return new;
end;
$$;

-- Enlace tardío: el usuario ya existía antes de que se creara su ficha
create function public.claim_patient()
returns uuid
language plpgsql security definer set search_path = ''
as $$
begin
  update public.patients p set user_id = auth.uid()
  where lower(p.email) = (select lower(u.email) from auth.users u where u.id = auth.uid())
    and p.user_id is null
    and not exists (select 1 from public.profiles pr where pr.id = auth.uid());
  return public.my_patient_id();
end;
$$;

-- Ya hay usuarios no-equipo en auth: las políticas "equipo" exigen perfil.
-- (exercises y forms se quedan legibles: el cliente necesita nombres/videos
--  de ejercicios y, más adelante, definiciones de formularios)
drop policy "profiles: equipo ve todos" on public.profiles;
create policy "profiles: equipo ve todos" on public.profiles
  for select to authenticated using (public.my_role() is not null);

drop policy "role_tabs: equipo lee" on public.role_tabs;
create policy "role_tabs: equipo lee" on public.role_tabs
  for select to authenticated using (public.my_role() is not null);

drop policy "notifications: equipo crea" on public.notifications;
create policy "notifications: equipo crea" on public.notifications
  for insert to authenticated with check (public.my_role() is not null);

drop policy "schedules: equipo lee" on public.closer_schedules;
create policy "schedules: equipo lee" on public.closer_schedules
  for select to authenticated using (public.my_role() is not null);

drop policy "templates: equipo lee" on public.message_templates;
create policy "templates: equipo lee" on public.message_templates
  for select to authenticated using (public.my_role() is not null);

drop policy "programs: equipo lee" on public.programs;
create policy "programs: equipo lee" on public.programs
  for select to authenticated using (public.my_role() is not null);

drop policy "program_sessions: equipo lee" on public.program_sessions;
create policy "program_sessions: equipo lee" on public.program_sessions
  for select to authenticated using (public.my_role() is not null);

-- El cliente lee su ficha y sus sesiones
create policy "patients: cliente ve su ficha" on public.patients
  for select to authenticated using (user_id = auth.uid());

create policy "patient_sessions: cliente ve las suyas" on public.patient_sessions
  for select to authenticated using (patient_id = public.my_patient_id());

-- Registro post-sesión desde la app (única vía de escritura del cliente)
create function public.complete_my_session(
  p_session uuid,
  p_status text,
  p_rpe int default null,
  p_pain int default null,
  p_feedback text default ''
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_status not in ('completada', 'saltada', 'pendiente') then
    raise exception 'Estado no válido';
  end if;
  update public.patient_sessions
  set status = p_status,
      rpe = case when p_status = 'completada' then p_rpe else null end,
      pain = case when p_status = 'completada' then p_pain else null end,
      feedback = case when p_status = 'completada' then coalesce(p_feedback, '') else '' end,
      completed_at = case when p_status = 'completada' then now() else null end
  where id = p_session and patient_id = public.my_patient_id();
  if not found then
    raise exception 'No autorizado';
  end if;
end;
$$;

revoke execute on function public.my_patient_id() from anon;
revoke execute on function public.claim_patient() from anon;
revoke execute on function public.complete_my_session(uuid, text, int, int, text) from anon;
