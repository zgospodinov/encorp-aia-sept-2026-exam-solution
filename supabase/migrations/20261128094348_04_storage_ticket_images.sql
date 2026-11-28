-- Private bucket for ticket photos: JPG/JPEG/PNG/WEBP, max 5 MB
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ticket-images', 'ticket-images', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Anonymous customers may only upload (no read, update or delete), into uploads/ only
create policy "anon upload ticket images" on storage.objects
  for insert to anon
  with check (bucket_id = 'ticket-images' and (storage.foldername(name))[1] = 'uploads');

-- Approved staff can read images (dashboard shows them via signed URLs)
create policy "staff read ticket images" on storage.objects
  for select to authenticated
  using (bucket_id = 'ticket-images' and (select private.is_staff()));
