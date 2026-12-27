-- Grant read-only SELECT access to service_role for server-side jobs
-- (such as the optional Google Apps Script daily vocabulary email digest).

grant usage on schema public to service_role;

grant select on table
  public.word_definitions,
  public.books
to service_role;
