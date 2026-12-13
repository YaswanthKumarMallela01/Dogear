-- Dogear initial schema: all 8 application tables, constraints, indexes, triggers, and Row Level Security.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Books library metadata
create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null check (char_length(trim(title)) > 0),
  author text not null default '',
  storage_path text not null unique,
  file_size_bytes bigint not null check (file_size_bytes > 0 and file_size_bytes <= 52428800),
  total_pages integer not null check (total_pages > 0),
  cover_data_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint books_storage_path_matches_owner check (
    storage_path = (user_id::text || '/' || id::text || '.pdf')
  )
);

create index if not exists idx_books_user_updated on public.books (user_id, updated_at desc);

create or replace function public.enforce_books_storage_quota()
returns trigger
language plpgsql
as $$
declare
  used_bytes bigint;
  max_quota_bytes constant bigint := 1073741824; -- 1 GB total per user
begin
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));

  select coalesce(sum(b.file_size_bytes), 0)
    into used_bytes
    from public.books b
   where b.user_id = new.user_id
     and b.id <> new.id;

  if (used_bytes + new.file_size_bytes) > max_quota_bytes then
    raise exception 'Storage quota exceeded: 1 GB total storage limit per account.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_books_set_updated_at on public.books;
create trigger trg_books_set_updated_at
before update on public.books
for each row execute function public.set_updated_at();

drop trigger if exists trg_books_enforce_quota on public.books;
create trigger trg_books_enforce_quota
before insert or update of file_size_bytes on public.books
for each row execute function public.enforce_books_storage_quota();

-- 2. Reading progress (last page & last read timestamp)
create table if not exists public.reading_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  book_id uuid not null references public.books(id) on delete cascade,
  current_page integer not null default 1 check (current_page >= 1),
  last_read_at timestamptz not null default now(),
  unique (user_id, book_id)
);

create index if not exists idx_reading_progress_user_book
  on public.reading_progress (user_id, book_id);

-- 3. Highlights (normalized 0..1 coordinates per page)
create table if not exists public.highlights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  book_id uuid not null references public.books(id) on delete cascade,
  page_number integer not null check (page_number >= 1),
  selected_text text not null check (char_length(trim(selected_text)) > 0),
  color text not null default 'amber' check (color in ('amber', 'sage', 'sky', 'rose')),
  rects jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_highlights_user_book_page
  on public.highlights (user_id, book_id, page_number);

-- 4. Notes (standalone page notes or attached to a highlight)
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  book_id uuid not null references public.books(id) on delete cascade,
  highlight_id uuid references public.highlights(id) on delete cascade,
  page_number integer not null check (page_number >= 1),
  content text not null check (char_length(trim(content)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_notes_user_book_page
  on public.notes (user_id, book_id, page_number);

drop trigger if exists trg_notes_set_updated_at on public.notes;
create trigger trg_notes_set_updated_at
before update on public.notes
for each row execute function public.set_updated_at();

-- 5. Bookmarks
create table if not exists public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  book_id uuid not null references public.books(id) on delete cascade,
  page_number integer not null check (page_number >= 1),
  label text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, book_id, page_number)
);

create index if not exists idx_bookmarks_user_book
  on public.bookmarks (user_id, book_id, page_number);

-- 6. Cached OCR / extracted page text and normalized word boxes
create table if not exists public.page_text (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  book_id uuid not null references public.books(id) on delete cascade,
  page_number integer not null check (page_number >= 1),
  text text not null default '',
  words jsonb not null default '[]'::jsonb,
  source text not null default 'ocr' check (source in ('pdf', 'ocr')),
  created_at timestamptz not null default now(),
  unique (user_id, book_id, page_number)
);

create index if not exists idx_page_text_user_book_page
  on public.page_text (user_id, book_id, page_number);

-- 7. Daily reading habit sessions (keyed by user's local calendar date)
create table if not exists public.reading_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  book_id uuid not null references public.books(id) on delete cascade,
  local_date date not null,
  active_seconds integer not null default 0 check (active_seconds >= 0),
  pages_read integer not null default 0 check (pages_read >= 0),
  updated_at timestamptz not null default now(),
  unique (user_id, book_id, local_date)
);

create index if not exists idx_reading_sessions_user_date
  on public.reading_sessions (user_id, local_date desc);

drop trigger if exists trg_reading_sessions_set_updated_at on public.reading_sessions;
create trigger trg_reading_sessions_set_updated_at
before update on public.reading_sessions
for each row execute function public.set_updated_at();

-- 8. User settings (theme, sound, daily goal, speech preferences)
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  theme text not null default 'day' check (theme in ('day', 'sepia', 'night')),
  sound_enabled boolean not null default true,
  sound_volume numeric(3, 2) not null default 0.50 check (sound_volume >= 0 and sound_volume <= 1),
  daily_goal_unit text not null default 'minutes' check (daily_goal_unit in ('minutes', 'pages')),
  daily_goal_target integer not null default 20 check (daily_goal_target >= 1),
  speech_rate numeric(3, 2) not null default 1.00 check (speech_rate >= 0.5 and speech_rate <= 2.5),
  speech_voice_uri text,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_user_settings_set_updated_at on public.user_settings;
create trigger trg_user_settings_set_updated_at
before update on public.user_settings
for each row execute function public.set_updated_at();

-- Enable Row Level Security on every table
alter table public.books enable row level security;
alter table public.reading_progress enable row level security;
alter table public.highlights enable row level security;
alter table public.notes enable row level security;
alter table public.bookmarks enable row level security;
alter table public.page_text enable row level security;
alter table public.reading_sessions enable row level security;
alter table public.user_settings enable row level security;

-- RLS Policies: books
drop policy if exists "books_select_own" on public.books;
create policy "books_select_own"
  on public.books for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "books_insert_own" on public.books;
create policy "books_insert_own"
  on public.books for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "books_update_own" on public.books;
create policy "books_update_own"
  on public.books for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "books_delete_own" on public.books;
create policy "books_delete_own"
  on public.books for delete to authenticated
  using (auth.uid() = user_id);

-- RLS Policies: reading_progress
drop policy if exists "reading_progress_select_own" on public.reading_progress;
create policy "reading_progress_select_own"
  on public.reading_progress for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "reading_progress_insert_own" on public.reading_progress;
create policy "reading_progress_insert_own"
  on public.reading_progress for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "reading_progress_update_own" on public.reading_progress;
create policy "reading_progress_update_own"
  on public.reading_progress for update to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "reading_progress_delete_own" on public.reading_progress;
create policy "reading_progress_delete_own"
  on public.reading_progress for delete to authenticated
  using (auth.uid() = user_id);

-- RLS Policies: highlights
drop policy if exists "highlights_select_own" on public.highlights;
create policy "highlights_select_own"
  on public.highlights for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "highlights_insert_own" on public.highlights;
create policy "highlights_insert_own"
  on public.highlights for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "highlights_update_own" on public.highlights;
create policy "highlights_update_own"
  on public.highlights for update to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "highlights_delete_own" on public.highlights;
create policy "highlights_delete_own"
  on public.highlights for delete to authenticated
  using (auth.uid() = user_id);

-- RLS Policies: notes
drop policy if exists "notes_select_own" on public.notes;
create policy "notes_select_own"
  on public.notes for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "notes_insert_own" on public.notes;
create policy "notes_insert_own"
  on public.notes for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "notes_update_own" on public.notes;
create policy "notes_update_own"
  on public.notes for update to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "notes_delete_own" on public.notes;
create policy "notes_delete_own"
  on public.notes for delete to authenticated
  using (auth.uid() = user_id);

-- RLS Policies: bookmarks
drop policy if exists "bookmarks_select_own" on public.bookmarks;
create policy "bookmarks_select_own"
  on public.bookmarks for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "bookmarks_insert_own" on public.bookmarks;
create policy "bookmarks_insert_own"
  on public.bookmarks for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "bookmarks_update_own" on public.bookmarks;
create policy "bookmarks_update_own"
  on public.bookmarks for update to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "bookmarks_delete_own" on public.bookmarks;
create policy "bookmarks_delete_own"
  on public.bookmarks for delete to authenticated
  using (auth.uid() = user_id);

-- RLS Policies: page_text
drop policy if exists "page_text_select_own" on public.page_text;
create policy "page_text_select_own"
  on public.page_text for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "page_text_insert_own" on public.page_text;
create policy "page_text_insert_own"
  on public.page_text for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "page_text_update_own" on public.page_text;
create policy "page_text_update_own"
  on public.page_text for update to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "page_text_delete_own" on public.page_text;
create policy "page_text_delete_own"
  on public.page_text for delete to authenticated
  using (auth.uid() = user_id);

-- RLS Policies: reading_sessions
drop policy if exists "reading_sessions_select_own" on public.reading_sessions;
create policy "reading_sessions_select_own"
  on public.reading_sessions for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "reading_sessions_insert_own" on public.reading_sessions;
create policy "reading_sessions_insert_own"
  on public.reading_sessions for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "reading_sessions_update_own" on public.reading_sessions;
create policy "reading_sessions_update_own"
  on public.reading_sessions for update to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "reading_sessions_delete_own" on public.reading_sessions;
create policy "reading_sessions_delete_own"
  on public.reading_sessions for delete to authenticated
  using (auth.uid() = user_id);

-- RLS Policies: user_settings
drop policy if exists "user_settings_select_own" on public.user_settings;
create policy "user_settings_select_own"
  on public.user_settings for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "user_settings_insert_own" on public.user_settings;
create policy "user_settings_insert_own"
  on public.user_settings for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "user_settings_update_own" on public.user_settings;
create policy "user_settings_update_own"
  on public.user_settings for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "user_settings_delete_own" on public.user_settings;
create policy "user_settings_delete_own"
  on public.user_settings for delete to authenticated
  using (auth.uid() = user_id);

-- Table-level grants required by Supabase PostgREST for authenticated role
grant usage on schema public to authenticated;

grant select, insert, update, delete on table
  public.books,
  public.reading_progress,
  public.highlights,
  public.notes,
  public.bookmarks,
  public.page_text,
  public.reading_sessions,
  public.user_settings
to authenticated;
