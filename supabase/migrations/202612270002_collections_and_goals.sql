-- Optional enhancements:
-- 1. Custom collections / shelves tags on public.books
-- 2. Yearly reading book goal on public.user_settings
-- 3. Spaced-repetition vocabulary flashcard progress (SM-2) in public.word_review_progress

alter table public.books
  add column if not exists collections jsonb not null default '[]'::jsonb;

alter table public.user_settings
  add column if not exists yearly_book_goal integer not null default 12
  check (yearly_book_goal >= 1 and yearly_book_goal <= 365);

create table if not exists public.word_review_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  definition_id uuid not null references public.word_definitions(id) on delete cascade,
  reps integer not null default 0 check (reps >= 0),
  lapses integer not null default 0 check (lapses >= 0),
  interval_days integer not null default 0 check (interval_days >= 0),
  ease_factor numeric(4,2) not null default 2.50 check (ease_factor >= 1.30 and ease_factor <= 3.50),
  due_at timestamptz not null default now(),
  last_reviewed_at timestamptz,
  unique (user_id, definition_id)
);

create index if not exists idx_word_review_user_due
  on public.word_review_progress (user_id, due_at);

alter table public.word_review_progress enable row level security;

drop policy if exists "word_review_select_own" on public.word_review_progress;
create policy "word_review_select_own"
  on public.word_review_progress for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "word_review_insert_own" on public.word_review_progress;
create policy "word_review_insert_own"
  on public.word_review_progress for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.word_definitions wd
      where wd.id = definition_id and wd.user_id = auth.uid()
    )
  );

drop policy if exists "word_review_update_own" on public.word_review_progress;
create policy "word_review_update_own"
  on public.word_review_progress for update to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.word_definitions wd
      where wd.id = definition_id and wd.user_id = auth.uid()
    )
  );

drop policy if exists "word_review_delete_own" on public.word_review_progress;
create policy "word_review_delete_own"
  on public.word_review_progress for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on table public.word_review_progress to authenticated;
