-- Fase 2 (CHT2-03): adjuntos del chat en Supabase Storage.
--
-- Bucket privado 'adjuntos-chat'. Convención de rutas: '<thread_id>/<fichero>',
-- así las policies delegan en can_access_thread (mismas reglas que los
-- mensajes). La app muestra los adjuntos con URLs firmadas.

insert into storage.buckets (id, name, public, file_size_limit)
values ('adjuntos-chat', 'adjuntos-chat', false, 10485760) -- 10 MB
on conflict (id) do nothing;

create policy "adjuntos-chat: participantes leen" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'adjuntos-chat'
    and public.can_access_thread(((storage.foldername(name))[1])::uuid)
  );

create policy "adjuntos-chat: participantes suben" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'adjuntos-chat'
    and public.can_access_thread(((storage.foldername(name))[1])::uuid)
  );
