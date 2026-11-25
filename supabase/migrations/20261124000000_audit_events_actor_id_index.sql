-- Covering index for the audit_events.actor_id foreign key (flagged by the Supabase performance advisor).
create index if not exists audit_events_actor_id_idx on public.audit_events (actor_id);
