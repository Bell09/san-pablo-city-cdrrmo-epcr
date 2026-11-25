-- San Pablo City CDRRMO ePCR — initial schema
-- Auth: Supabase Auth. Authorization: RLS driven by public.profiles (role + status),
-- never by user-editable JWT metadata.

-- ---------------------------------------------------------------------------
-- Private schema for helper + trigger functions (not exposed via the Data API)
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  email text not null,
  role text not null default 'User' check (role in ('User', 'Administrator')),
  status text not null default 'Inactive' check (status in ('Active', 'Inactive', 'Removed')),
  must_change_password boolean not null default false,
  last_login_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index profiles_email_lower_key on public.profiles (lower(email));
alter table public.profiles enable row level security;

-- ---------------------------------------------------------------------------
-- Authorization helpers (SECURITY DEFINER so they can read profiles without
-- recursing through its own RLS; kept in the private schema)
-- ---------------------------------------------------------------------------
create or replace function private.is_active_user()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.status = 'Active'
  );
$$;

create or replace function private.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.status = 'Active' and p.role = 'Administrator'
  );
$$;

revoke execute on function private.is_active_user() from public, anon;
revoke execute on function private.is_admin() from public, anon;
grant execute on function private.is_active_user() to authenticated;
grant execute on function private.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- New auth user -> profile.
-- Only accounts provisioned by the admin-users Edge Function (service role sets
-- app_metadata.provisioned) become Active. Anything else (e.g. a self sign-up)
-- gets an Inactive profile with no access to data.
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_provisioned boolean := coalesce(new.raw_app_meta_data ->> 'provisioned', '') = 'true';
  v_role text := case
    when v_provisioned and new.raw_app_meta_data ->> 'role' = 'Administrator' then 'Administrator'
    else 'User'
  end;
  v_name text := left(
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)),
    120
  );
begin
  insert into public.profiles (id, name, email, role, status, must_change_password)
  values (
    new.id, v_name, new.email, v_role,
    case when v_provisioned then 'Active' else 'Inactive' end,
    v_provisioned
  );
  return new;
end;
$$;
revoke execute on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- audit_events (written only by triggers / service role; read by admins)
-- ---------------------------------------------------------------------------
create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  actor_id uuid references auth.users (id) on delete set null,
  actor text not null,
  action text not null,
  detail text not null default ''
);
create index audit_events_at_idx on public.audit_events (at desc);
alter table public.audit_events enable row level security;

-- ---------------------------------------------------------------------------
-- records (the ePCR)
-- ---------------------------------------------------------------------------
create sequence public.epcr_control_no_seq start with 1281 minvalue 1;

create table public.records (
  id text primary key,                       -- e.g. SP-2026-1296 (assigned by trigger)
  control_no integer not null unique,
  status text not null default 'Draft' check (status in ('Draft', 'Submitted', 'Archived')),
  owner_id uuid not null references public.profiles (id),
  owner_email text not null,
  owner_name text not null,
  created_at timestamptz not null default now(),
  last_edited_by text not null default '',
  last_edited_at timestamptz not null default now(),

  -- I. Incident information
  date date not null,
  time_call text not null default '',
  time_response text not null default '',
  time_arrival text not null default '',
  barangay text not null,
  location text not null default '',
  category text not null check (category in ('Road Crash', 'Fire Incident', 'Medical Assistance', 'Other')),
  responders text not null default '',
  mechanisms jsonb not null default '[]' check (jsonb_typeof(mechanisms) = 'array'),
  mechanism_other text not null default '',
  mechanism_notes text not null default '',
  nature_of_illness text not null default '',

  -- II. Patient information
  name text not null check (char_length(name) between 1 and 200),
  address text not null default '',
  contact text not null default '',
  age text not null default '',
  sex text not null default 'Male' check (sex in ('Male', 'Female')),
  dob date,

  -- III. Initial assessment
  bp text not null default '',
  temp text not null default '',
  rr text not null default '',
  pr text not null default '',
  o2 text not null default '',
  loc jsonb not null default '{}' check (jsonb_typeof(loc) = 'object'),
  gcs text not null default '',
  severity text not null default 'Stable' check (severity in ('Stable', 'Unstable', 'Critical')),
  airway text not null default '',
  breathing text not null default '',
  circulation text not null default '',

  -- IV. Injury assessment
  dcap jsonb not null default '[]' check (jsonb_typeof(dcap) = 'array'),
  dcap_notes text not null default '',
  marks jsonb not null default '[]' check (jsonb_typeof(marks) = 'array'),
  photos jsonb not null default '[]' check (jsonb_typeof(photos) = 'array'),  -- [{id,name,path}] -> storage

  -- V. Care provided
  care jsonb not null default '[]' check (jsonb_typeof(care) = 'array'),
  care_other text not null default '',

  -- VI. Disposition
  disposition text not null default '',
  facility text not null default '',
  waiver jsonb not null default '{}' check (jsonb_typeof(waiver) = 'object'),

  -- VII / VIII
  remarks text not null default '',
  cert_name text not null default '',
  cert_signature text not null default '',
  cert_at timestamptz,

  history jsonb not null default '[]' check (jsonb_typeof(history) = 'array')
);
create index records_owner_id_idx on public.records (owner_id);
create index records_date_idx on public.records (date desc);
create index records_category_idx on public.records (category);
create index records_status_idx on public.records (status);
alter table public.records enable row level security;

-- BEFORE INSERT: server-assigned identity, ownership and timestamps
create or replace function private.records_before_insert()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.profiles;
begin
  if v_uid is not null then
    select * into v_profile from public.profiles where id = v_uid;
    new.owner_id := v_uid;
    new.owner_name := v_profile.name;
    new.owner_email := v_profile.email;
    new.last_edited_by := v_profile.name;
    new.created_at := now();
    new.last_edited_at := now();
    if new.status not in ('Draft', 'Submitted') then
      raise exception 'New records must be Draft or Submitted';
    end if;
    new.control_no := nextval('public.epcr_control_no_seq');
    new.id := 'SP-' || extract(year from (now() at time zone 'Asia/Manila'))::int || '-' || new.control_no;
  else
    -- service role / migrations may supply explicit identity (e.g. data import)
    new.control_no := coalesce(new.control_no, nextval('public.epcr_control_no_seq'));
    new.id := coalesce(new.id, 'SP-' || extract(year from (now() at time zone 'Asia/Manila'))::int || '-' || new.control_no);
  end if;
  return new;
end;
$$;

-- BEFORE UPDATE: immutable identity, archived records are read-only
create or replace function private.records_before_update()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  new.id := old.id;
  new.control_no := old.control_no;
  new.owner_id := old.owner_id;
  new.owner_email := old.owner_email;
  new.owner_name := old.owner_name;
  new.created_at := old.created_at;

  if old.status = 'Archived' and new.status <> 'Submitted' then
    raise exception 'Archived records are read-only (restore the record to edit it)';
  end if;
  if old.status = 'Submitted' and new.status = 'Draft' then
    raise exception 'A submitted record cannot return to Draft';
  end if;

  new.last_edited_at := now();
  if v_uid is not null then
    new.last_edited_by := coalesce((select name from public.profiles where id = v_uid), new.last_edited_by);
  end if;
  return new;
end;
$$;

-- AFTER INSERT/UPDATE: authoritative audit trail (actor comes from auth.uid(), not the client)
create or replace function private.records_audit()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_actor text := coalesce((select name from public.profiles where id = v_uid), 'System');
  v_action text;
begin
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
$$;

revoke execute on function private.records_before_insert() from public, anon, authenticated;
revoke execute on function private.records_before_update() from public, anon, authenticated;
revoke execute on function private.records_audit() from public, anon, authenticated;

create trigger records_before_insert before insert on public.records
  for each row execute function private.records_before_insert();
create trigger records_before_update before update on public.records
  for each row execute function private.records_before_update();
create trigger records_audit after insert or update on public.records
  for each row execute function private.records_audit();

-- Sign-in audit + trusted last_login_at (clients may only touch this one column)
create or replace function private.profiles_login()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  new.last_login_at := now();
  insert into public.audit_events (actor_id, actor, action, detail)
  values (new.id, new.name, 'Sign in', 'Role: ' || new.role);
  return new;
end;
$$;
revoke execute on function private.profiles_login() from public, anon, authenticated;

create trigger profiles_login before update of last_login_at on public.profiles
  for each row execute function private.profiles_login();

-- ---------------------------------------------------------------------------
-- Table privileges (explicit; anon gets nothing) and RLS policies
-- ---------------------------------------------------------------------------
revoke all on public.profiles, public.records, public.audit_events from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (last_login_at) on public.profiles to authenticated;
grant select, insert, update on public.records to authenticated;   -- no DELETE: records are archived, never removed
grant select on public.audit_events to authenticated;

create policy "profiles: read self or admin" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

create policy "profiles: update own login time" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "records: read own or admin" on public.records
  for select to authenticated
  using (
    (select private.is_active_user())
    and (owner_id = (select auth.uid()) or (select private.is_admin()))
  );

create policy "records: insert as active user" on public.records
  for insert to authenticated
  with check ((select private.is_active_user()));

create policy "records: update own or admin" on public.records
  for update to authenticated
  using (
    (select private.is_active_user())
    and (owner_id = (select auth.uid()) or (select private.is_admin()))
  )
  with check (
    (select private.is_active_user())
    and (owner_id = (select auth.uid()) or (select private.is_admin()))
  );

create policy "audit: admins read" on public.audit_events
  for select to authenticated
  using ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- Reports: aggregates over the records the caller may see (SECURITY INVOKER,
-- so RLS applies: admins see everything, responders only their own).
-- ---------------------------------------------------------------------------
create or replace function public.report_stats(p_period text default 'Monthly')
returns jsonb
language plpgsql stable security invoker
set search_path = ''
as $$
declare
  v_unit text;
  v_step interval;
  v_n int := 6;
  v_start date;
  v_series jsonb;
  v_brgy jsonb;
  v_sev jsonb;
  v_tot jsonb;
begin
  if p_period not in ('Monthly', 'Quarterly', 'Yearly') then
    raise exception 'Invalid period: %', p_period;
  end if;
  v_unit := case p_period when 'Monthly' then 'month' when 'Quarterly' then 'quarter' else 'year' end;
  v_step := case p_period when 'Monthly' then interval '1 month' when 'Quarterly' then interval '3 months' else interval '1 year' end;
  v_start := (date_trunc(v_unit, (now() at time zone 'Asia/Manila')) - (v_n - 1) * v_step)::date;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'period', case p_period
        when 'Monthly' then to_char(b.bstart, 'Mon')
        when 'Quarterly' then 'Q' || extract(quarter from b.bstart)::int || ' ' || extract(year from b.bstart)::int
        else extract(year from b.bstart)::int::text end,
      'crash', coalesce(c.crash, 0),
      'fire', coalesce(c.fire, 0),
      'medical', coalesce(c.medical, 0)
    ) order by b.bstart), '[]'::jsonb)
  into v_series
  from (
    select (v_start::timestamp + g * v_step)::date as bstart from generate_series(0, v_n - 1) g
  ) b
  left join (
    select date_trunc(v_unit, r.date::timestamp)::date as bstart,
           count(*) filter (where r.category = 'Road Crash') as crash,
           count(*) filter (where r.category = 'Fire Incident') as fire,
           count(*) filter (where r.category = 'Medical Assistance') as medical
    from public.records r
    where r.status <> 'Draft' and r.date >= v_start
    group by 1
  ) c using (bstart);

  select coalesce(jsonb_agg(jsonb_build_object('barangay', t.barangay, 'count', t.n, 'flag', t.rk <= 2) order by t.rk), '[]'::jsonb)
  into v_brgy
  from (
    select r.barangay, count(*)::int as n, row_number() over (order by count(*) desc, r.barangay) as rk
    from public.records r
    where r.status <> 'Draft' and r.date >= v_start
    group by r.barangay
    order by n desc, r.barangay
    limit 6
  ) t;

  select jsonb_build_object(
    'stable', count(*) filter (where severity = 'Stable'),
    'unstable', count(*) filter (where severity = 'Unstable'),
    'critical', count(*) filter (where severity = 'Critical'))
  into v_sev
  from public.records where status <> 'Draft' and date >= v_start;

  select jsonb_build_object(
    'crash', count(*) filter (where category = 'Road Crash'),
    'fire', count(*) filter (where category = 'Fire Incident'),
    'medical', count(*) filter (where category = 'Medical Assistance'),
    'all', count(*))
  into v_tot
  from public.records where status <> 'Draft' and date >= v_start;

  return jsonb_build_object('series', v_series, 'barangays', v_brgy, 'severity', v_sev, 'totals', v_tot);
end;
$$;
revoke execute on function public.report_stats(text) from public, anon;
grant execute on function public.report_stats(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: private bucket for injury photos, one folder per record owner
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('epcr-photos', 'epcr-photos', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "epcr photos: read own folder or admin" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'epcr-photos'
    and (select private.is_active_user())
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin()))
  );

create policy "epcr photos: upload to own folder or admin" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'epcr-photos'
    and (select private.is_active_user())
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin()))
  );
