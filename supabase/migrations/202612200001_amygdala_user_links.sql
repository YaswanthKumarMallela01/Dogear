-- Secure 1:1 identity bridge between Amygdala Auth user IDs and existing Supabase Auth users.
-- Keeps all existing books, reading_progress, highlights, notes, bookmarks, page_text, reading_sessions,
-- user_settings, and private storage bucket objects ({user_id}/{book_id}.pdf) untouched under RLS.

create table if not exists public.amygdala_user_links (
  amygdala_user_id text primary key,
  supabase_user_id uuid not null unique references auth.users(id) on delete cascade,
  email text not null,
  linked_via text not null check (linked_via in ('created', 'verified_email', 'legacy_password')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_amygdala_user_links_supabase_user
  on public.amygdala_user_links (supabase_user_id);

alter table public.amygdala_user_links enable row level security;

-- Lock table strictly to server-side service_role; browser anon/authenticated roles cannot read or mutate links.
revoke all on table public.amygdala_user_links from public, anon, authenticated;
grant select, insert, update, delete on table public.amygdala_user_links to service_role;

drop trigger if exists trg_amygdala_user_links_set_updated_at on public.amygdala_user_links;
create trigger trg_amygdala_user_links_set_updated_at
before update on public.amygdala_user_links
for each row execute function public.set_updated_at();

-- Server-only lookup to check whether an existing Dogear Supabase user already owns this email.
create or replace function public.find_supabase_user_by_email(target_email text)
returns table (id uuid, email text)
language sql
security definer
set search_path = public, auth
as $$
  select u.id, u.email::text
  from auth.users u
  where lower(u.email) = lower(trim(target_email))
  order by u.created_at asc
  limit 1;
$$;

revoke all on function public.find_supabase_user_by_email(text) from public, anon, authenticated;
grant execute on function public.find_supabase_user_by_email(text) to service_role;
