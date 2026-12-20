-- Saved word definitions (underlined in the reader with hover tooltips).
-- Normalized 0..1 coordinates keep underlines accurate at every zoom level.

create table if not exists public.word_definitions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  book_id uuid not null references public.books(id) on delete cascade,
  page_number integer not null check (page_number >= 1),
  word text not null check (char_length(trim(word)) > 0),
  phonetic text,
  meanings jsonb not null default '[]'::jsonb,
  rects jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_word_definitions_user_book_page
  on public.word_definitions (user_id, book_id, page_number);

alter table public.word_definitions enable row level security;

drop policy if exists "word_definitions_select_own" on public.word_definitions;
create policy "word_definitions_select_own"
  on public.word_definitions for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "word_definitions_insert_own" on public.word_definitions;
create policy "word_definitions_insert_own"
  on public.word_definitions for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "word_definitions_update_own" on public.word_definitions;
create policy "word_definitions_update_own"
  on public.word_definitions for update to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "word_definitions_delete_own" on public.word_definitions;
create policy "word_definitions_delete_own"
  on public.word_definitions for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on table public.word_definitions to authenticated;
