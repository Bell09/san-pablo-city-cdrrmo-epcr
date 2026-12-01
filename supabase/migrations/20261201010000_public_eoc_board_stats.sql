-- Public login-screen EOC board. Returns aggregate counts only; no patient details.
-- Counts non-draft incidents dated within the last 30 calendar days.
create or replace function public.get_public_eoc_board_30_days()
returns table (crash bigint, fire bigint, medical bigint)
language sql
stable
security definer
set search_path = public
as $$
  select
    count(*) filter (where category = 'Road Crash') as crash,
    count(*) filter (where category = 'Fire Incident') as fire,
    count(*) filter (where category = 'Medical Assistance') as medical
  from public.records
  where status <> 'Draft'
    and date >= current_date - 29
    and date <= current_date;
$$;

revoke all on function public.get_public_eoc_board_30_days() from public;
grant execute on function public.get_public_eoc_board_30_days() to anon, authenticated;
