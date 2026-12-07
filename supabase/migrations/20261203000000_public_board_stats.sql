-- Aggregate-only counts for the login page's "EOC Operations Board (30 days)".
-- Returns three integers: no record, patient or owner data. Callable without signing in.
-- Drafts are excluded (they are not official reports yet); archived records still count.
create or replace function private.board_stats()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'crash',   count(*) filter (where category = 'Road Crash'),
    'fire',    count(*) filter (where category = 'Fire Incident'),
    'medical', count(*) filter (where category = 'Medical Assistance')
  )
  from public.records
  where status <> 'Draft'
    and date >= ((now() at time zone 'Asia/Manila')::date - 29);
$$;

revoke all on function private.board_stats() from public;
grant execute on function private.board_stats() to anon, authenticated;
grant usage on schema private to anon;

create or replace function public.board_stats()
returns json
language sql
stable
set search_path = ''
as $$
  select private.board_stats();
$$;

revoke all on function public.board_stats() from public;
grant execute on function public.board_stats() to anon, authenticated;
