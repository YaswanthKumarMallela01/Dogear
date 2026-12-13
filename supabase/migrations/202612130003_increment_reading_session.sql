-- Atomic daily reading session increment RPC (SECURITY INVOKER preserves RLS)

create or replace function public.increment_reading_session(
  p_book_id uuid,
  p_local_date date,
  p_seconds integer,
  p_pages integer
)
returns void
language plpgsql
security invoker
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_seconds < 0 or p_pages < 0 then
    raise exception 'Deltas must be non-negative';
  end if;

  insert into public.reading_sessions (user_id, book_id, local_date, active_seconds, pages_read)
  values (auth.uid(), p_book_id, p_local_date, p_seconds, p_pages)
  on conflict (user_id, book_id, local_date)
  do update set
    active_seconds = public.reading_sessions.active_seconds + excluded.active_seconds,
    pages_read = public.reading_sessions.pages_read + excluded.pages_read,
    updated_at = now();
end;
$$;

grant execute on function public.increment_reading_session(uuid, date, integer, integer) to authenticated;
