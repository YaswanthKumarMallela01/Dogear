-- Private storage bucket for uploaded PDF books ({user_id}/{book_id}.pdf)
-- Free plan per-file limit: 50 MB (52,428,800 bytes)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'books',
  'books',
  false,
  52428800,
  array['application/pdf']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = array['application/pdf'];

-- Note: RLS is already enabled on storage.objects by Supabase; do not run ALTER TABLE storage.objects.

drop policy if exists "books_storage_select_own" on storage.objects;
create policy "books_storage_select_own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'books'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "books_storage_insert_own" on storage.objects;
create policy "books_storage_insert_own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'books'
    and (storage.foldername(name))[1] = auth.uid()::text
    and name ~ ('^' || auth.uid()::text || '/[0-9a-fA-F-]{36}\.pdf$')
  );

drop policy if exists "books_storage_update_own" on storage.objects;
create policy "books_storage_update_own"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'books'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'books'
    and (storage.foldername(name))[1] = auth.uid()::text
    and name ~ ('^' || auth.uid()::text || '/[0-9a-fA-F-]{36}\.pdf$')
  );

drop policy if exists "books_storage_delete_own" on storage.objects;
create policy "books_storage_delete_own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'books'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
