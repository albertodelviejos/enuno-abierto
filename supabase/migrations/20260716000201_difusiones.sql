-- Fase 2 (CHT2-04): difusiones a segmentos de clientes.
--
-- Una difusión se materializa como mensaje 1:1 en el hilo directo de cada
-- cliente del segmento (como Harbiz): el cliente responde en privado y el
-- coach ve las respuestas en su bandeja. chat_broadcasts es el registro.

create table public.chat_broadcasts (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null,
  filters jsonb not null default '{}',
  recipients int not null default 0,
  created_at timestamptz not null default now()
);

alter table public.chat_broadcasts enable row level security;

create policy "chat_broadcasts: equipo lee" on public.chat_broadcasts
  for select to authenticated using (public.my_role() is not null);

-- Envía a los clientes del segmento (estado + plan de catálogo + programa de
-- entreno). Un coach solo alcanza a sus clientes; admin a todos.
create function public.send_broadcast(
  p_body text,
  p_status public.client_status default 'activo',
  p_plan uuid default null,
  p_program uuid default null
) returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_count int := 0;
  v_thread uuid;
  r record;
begin
  if public.my_role() is null then
    raise exception 'No autorizado';
  end if;
  if coalesce(trim(p_body), '') = '' then
    raise exception 'Mensaje vacío';
  end if;

  for r in
    select c.id from public.clients c
    where (p_status is null or c.status = p_status)
      and (p_plan is null or c.plan_id = p_plan)
      and (public.my_role() = 'admin' or c.coach_id = auth.uid())
      and (p_program is null or exists (
        select 1 from public.client_programs cp
        where cp.client_id = c.id and cp.program_id = p_program and cp.active
      ))
  loop
    select id into v_thread from public.chat_threads where client_id = r.id;
    if v_thread is null then
      insert into public.chat_threads (kind, client_id)
      values ('directo', r.id)
      returning id into v_thread;
    end if;
    insert into public.chat_thread_messages (thread_id, author_id, body)
    values (v_thread, auth.uid(), trim(p_body));
    v_count := v_count + 1;
  end loop;

  insert into public.chat_broadcasts (sender_id, body, filters, recipients)
  values (
    auth.uid(),
    trim(p_body),
    jsonb_strip_nulls(jsonb_build_object(
      'status', p_status, 'plan', p_plan, 'program', p_program
    )),
    v_count
  );
  return v_count;
end;
$$;

revoke execute on function
  public.send_broadcast(text, public.client_status, uuid, uuid) from anon;
