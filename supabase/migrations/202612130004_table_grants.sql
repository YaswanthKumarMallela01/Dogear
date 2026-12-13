-- Grant table and RPC permissions to authenticated users so PostgREST API calls
-- respect Row Level Security policies rather than failing with 42501 permission denied.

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

grant execute on function public.increment_reading_session(uuid, date, integer, integer) to authenticated;
