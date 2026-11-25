-- Preview of the control number the NEXT saved record will receive.
-- Reads the sequence without consuming it. The real number is still assigned by the
-- records_before_insert trigger, so this can be off only if two people save at the same moment.
create or replace function private.next_control_no()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  nxt integer;
begin
  if not private.is_active_user() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select case when is_called then last_value + 1 else last_value end
    into nxt
    from public.epcr_control_no_seq;
  return nxt;
end;
$$;

revoke all on function private.next_control_no() from public, anon;
grant execute on function private.next_control_no() to authenticated;

create or replace function public.next_control_no()
returns integer
language sql
stable
set search_path = ''
as $$
  select private.next_control_no();
$$;

revoke all on function public.next_control_no() from public, anon;
grant execute on function public.next_control_no() to authenticated;
