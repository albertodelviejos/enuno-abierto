-- Fase 5 (RET-05): fotos de progreso.
--
-- El cliente sube fotos con fecha desde /mi/progreso y las compara lado a
-- lado; el coach las ve en la ficha. Bucket privado 'fotos-progreso' con la
-- convención de rutas '<client_id>/<fichero>' (mismo patrón que
-- adjuntos-chat): las policies de Storage delegan en can_manage_client /
-- my_client_id y la app muestra las fotos con URLs firmadas.

create table public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  date date not null default current_date,
  caption text not null default '',
  path text not null,
  created_at timestamptz not null default now()
);

create index progress_photos_client on public.progress_photos (client_id, date desc);

alter table public.progress_photos enable row level security;

create policy "progress_photos: coach de su cliente" on public.progress_photos
  for all to authenticated
  using (public.can_manage_client(client_id))
  with check (public.can_manage_client(client_id));

create policy "progress_photos: cliente ve las suyas" on public.progress_photos
  for select to authenticated using (client_id = public.my_client_id());

create policy "progress_photos: cliente sube las suyas" on public.progress_photos
  for insert to authenticated with check (client_id = public.my_client_id());

create policy "progress_photos: cliente borra las suyas" on public.progress_photos
  for delete to authenticated using (client_id = public.my_client_id());

insert into storage.buckets (id, name, public, file_size_limit)
values ('fotos-progreso', 'fotos-progreso', false, 10485760) -- 10 MB
on conflict (id) do nothing;

create policy "fotos-progreso: coach o dueño lee" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'fotos-progreso'
    and (
      ((storage.foldername(name))[1])::uuid = public.my_client_id()
      or public.can_manage_client(((storage.foldername(name))[1])::uuid)
    )
  );

create policy "fotos-progreso: coach o dueño sube" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'fotos-progreso'
    and (
      ((storage.foldername(name))[1])::uuid = public.my_client_id()
      or public.can_manage_client(((storage.foldername(name))[1])::uuid)
    )
  );

create policy "fotos-progreso: coach o dueño borra" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'fotos-progreso'
    and (
      ((storage.foldername(name))[1])::uuid = public.my_client_id()
      or public.can_manage_client(((storage.foldername(name))[1])::uuid)
    )
  );
