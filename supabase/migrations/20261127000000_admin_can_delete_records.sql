-- Administrators may permanently delete records. Everyone else still cannot.
grant delete on public.records to authenticated;

create policy "records: delete admin only"
  on public.records
  for delete
  to authenticated
  using ((select private.is_admin()));

-- Audit deletions too (the log keeps the record id and status, never patient details).
create or replace function private.records_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_actor text := coalesce((select name from public.profiles where id = v_uid), 'System');
  v_action text;
begin
  if tg_op = 'DELETE' then
    insert into public.audit_events (actor_id, actor, action, detail)
    values (v_uid, v_actor, 'Record deleted', old.id || ' (' || old.status || ')');
    return null;
  end if;

  if tg_op = 'INSERT' then
    v_action := case new.status when 'Submitted' then 'Record created & submitted' else 'Record created (draft)' end;
  elsif old.status is distinct from new.status then
    v_action := case
      when new.status = 'Archived' then 'Record archived'
      when old.status = 'Archived' then 'Record restored'
      when new.status = 'Submitted' then 'Record submitted'
      else 'Record modified'
    end;
  else
    v_action := 'Record modified';
  end if;
  insert into public.audit_events (actor_id, actor, action, detail)
  values (v_uid, v_actor, v_action, new.id || ' (' || new.status || ')');
  return null;
end;
$function$;

drop trigger if exists records_audit on public.records;
create trigger records_audit
  after insert or update or delete on public.records
  for each row execute function private.records_audit();

-- Let administrators remove a deleted record's photos from storage.
create policy "epcr photos: admin delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'epcr-photos'
    and (select private.is_active_user())
    and (select private.is_admin())
  );
