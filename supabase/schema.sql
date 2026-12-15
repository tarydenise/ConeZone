-- =========================================================
-- F1: Profiles (one row per user: name, role, active)
-- =========================================================
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (
    char_length(name) between 1 and 100
  ),
  role text not null default 'field_worker' check (
    role in (
      'admin',
      'dispatcher',
      'supervisor',
      'field_worker'
    )
  ),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
-- Users can read their own profile. Nobody can change roles from the app.
-- (F2 adds more read rules, for example Dispatchers seeing everyone.)
create policy "Users can read their own profile" on public.profiles for
select to authenticated using (
    (
      select auth.uid()
    ) = id
  );
create policy "Users can update their own profile" on public.profiles for
update to authenticated using (
    (
      select auth.uid()
    ) = id
  ) with check (
    (
      select auth.uid()
    ) = id
  );
revoke
update on public.profiles
from authenticated,
  anon;
grant
update (name) on public.profiles to authenticated;

-- Private contact details are kept separate because office and crew policies
-- allow other users to read rows in profiles.
create table public.profile_details (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  phone text check (
    phone is null
    or (
      char_length(phone) <= 20
      and phone ~ '^[0-9+() -]*$'
    )
  ),
  certifications text check (
    certifications is null
    or char_length(certifications) <= 500
  )
);
alter table public.profile_details enable row level security;
grant select on public.profile_details to authenticated;
create policy "Users can read their own private profile details" on public.profile_details for
select to authenticated using (
    (
      select auth.uid()
    ) = user_id
  );

create function public.update_my_profile(
  p_name text,
  p_phone text,
  p_certifications text
) returns void language plpgsql security definer
set search_path = '' as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if p_name is null or char_length(btrim(p_name)) not between 1 and 100 then
    raise exception 'Name must be between 1 and 100 characters';
  end if;
  if p_phone is not null
    and (char_length(p_phone) > 20 or p_phone !~ '^[0-9+() -]*$') then
    raise exception 'Enter a valid phone number';
  end if;
  if p_certifications is not null and char_length(p_certifications) > 500 then
    raise exception 'Certifications must be 500 characters or fewer';
  end if;

  update public.profiles
  set name = btrim(p_name)
  where id = v_user_id;

  if not found then
    raise exception 'Profile not found';
  end if;

  insert into public.profile_details (user_id, phone, certifications)
  values (
    v_user_id,
    nullif(btrim(p_phone), ''),
    nullif(btrim(p_certifications), '')
  )
  on conflict (user_id) do update
  set phone = excluded.phone,
      certifications = excluded.certifications;
end;
$$;
revoke execute on function public.update_my_profile(text, text, text)
from public,
  anon;
grant execute on function public.update_my_profile(text, text, text) to authenticated;

-- Make a profile automatically when someone signs up.
-- New users always start as Field Workers (the column default).
create function public.handle_new_user() returns trigger language plpgsql security definer
set search_path = '' as $$ begin
insert into public.profiles (id, name)
values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'name'), ''),
      split_part(new.email, '@', 1)
    )
  );
return new;
end;
$$;
create trigger on_auth_user_created
after
insert on auth.users for each row execute function public.handle_new_user();
-- =========================================================
-- F2: Role helpers (every later policy uses these)
-- =========================================================
-- The logged-in user's role, or null if they're logged out or deactivated.
-- Policies use this, so a deactivated user is treated as logged out everywhere.
create function public.my_role() returns text language sql stable security definer
set search_path = '' as $$
select role
from public.profiles
where id = (
    select auth.uid()
  )
  and is_active $$;
-- True for Dispatchers and Admins (the "office" roles).
create function public.is_office() returns boolean language sql stable security definer
set search_path = '' as $$
select coalesce(
    public.my_role() in ('admin', 'dispatcher'),
    false
  ) $$;
-- Dispatchers and Admins can see everyone (needed to assign crews in F7).
create policy "Office can read all profiles" on public.profiles for
select to authenticated using (public.is_office());
-- =========================================================
-- F6: Jobs
-- =========================================================
create table public.jobs (
  id bigint generated always as identity primary key,
  title text not null check (
    char_length(btrim(title)) between 1 and 120
  ),
  client_name text check (char_length(client_name) <= 120),
  address text not null check (
    char_length(btrim(address)) between 1 and 200
  ),
  date date not null,
  start_time time without time zone not null,
  end_time time without time zone not null,
  workers_needed integer not null default 1 check (
    workers_needed between 1 and 50
  ),
  notes text check (char_length(notes) <= 2000),
  status text not null default 'open' check (
    status in (
      'open',
      'staffed',
      'in_progress',
      'completed',
      'cancelled'
    )
  ),
  created_by uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Equal times are rejected. An earlier end time means overnight (the app handles that).
  constraint jobs_end_not_equal_start check (start_time <> end_time)
);
-- The job list sorts by date, then start time
create index jobs_date_start_time_idx on public.jobs (date, start_time);
alter table public.jobs enable row level security;
-- Office roles (Dispatcher, Admin) can read every job.
-- (F7 adds a policy so workers can read jobs they're assigned to.)
create policy "Office can read jobs" on public.jobs for
select to authenticated using (public.is_office());
-- Office roles can create jobs, and created_by must be themselves.
create policy "Office can create jobs" on public.jobs for
insert to authenticated with check (
    public.is_office()
    and created_by = (
      select auth.uid()
    )
  );
-- Office roles can edit jobs.
-- (The status rules come later as a trigger.)
create policy "Office can edit jobs" on public.jobs for
update to authenticated using (public.is_office()) with check (public.is_office());
-- Office roles can delete jobs.
create policy "Office can delete jobs" on public.jobs for delete to authenticated using (public.is_office());
-- Final jobs (completed or cancelled) can't be changed.
-- Milestone 7 grows this into the full status rules.
create function public.protect_final_jobs() returns trigger language plpgsql
set search_path = '' as $$ begin if old.status in ('completed', 'cancelled') then -- PT409 makes Supabase answer with HTTP 409 (conflict), matching the F6 plan
  raise exception 'This job can no longer be edited' using errcode = 'PT409';
end if;
return new;
end;
$$;
create trigger jobs_protect_final before
update on public.jobs for each row execute function public.protect_final_jobs();
-- =========================================================
-- F6: Status rules
-- =========================================================
-- Grow the trigger into the full set of job rules.
-- (create or replace keeps the existing trigger attached.)
create or replace function public.protect_final_jobs() returns trigger language plpgsql
set search_path = '' as $$ begin -- 1. Final jobs can't change at all
  if old.status in ('completed', 'cancelled') then raise exception 'This job can no longer be edited' using errcode = 'PT409';
end if;
-- 2. Status can only move along allowed paths
if new.status is distinct
from old.status then if not (
    (
      new.status = 'in_progress'
      and old.status in ('open', 'staffed')
    )
    or (
      new.status = 'completed'
      and old.status = 'in_progress'
    )
    or (
      new.status = 'cancelled'
      and old.status in ('open', 'staffed', 'in_progress')
    )
    or (
      new.status = 'staffed'
      and old.status = 'open'
    )
    or -- automatic, F7 only
    (
      new.status = 'open'
      and old.status = 'staffed'
    ) -- automatic, F7 only
  ) then raise exception 'That status change is not allowed' using errcode = 'PT409';
end if;
end if;
-- The database stamps the edit time, so the browser can't fake it
new.updated_at := now();
return new;
end;
$$;
-- The browser may edit job details, but never status or created_by directly.
revoke
update on public.jobs
from authenticated,
  anon;
grant update (
    title,
    client_name,
    address,
    date,
    start_time,
    end_time,
    workers_needed,
    notes
  ) on public.jobs to authenticated;
-- New jobs always start as Open and belong to whoever created them.
revoke
insert on public.jobs
from authenticated,
  anon;
grant insert (
    title,
    client_name,
    address,
    date,
    start_time,
    end_time,
    workers_needed,
    notes
  ) on public.jobs to authenticated;
-- The only way a person can change a job's status.
-- Office roles can change any job. A Supervisor can start or complete a job they're on.
create or replace function public.set_job_status(p_job_id bigint, p_status text) returns void language plpgsql security definer
set search_path = '' as $$ begin if not public.is_office() then if public.my_role() is distinct
from 'supervisor' then raise exception 'You do not have access to this action' using errcode = 'PT403';
end if;
-- Not on this job: answer Not found, so job ids can't be probed
if not public.is_job_member(p_job_id) then raise exception 'Not found' using errcode = 'PT404';
end if;
-- Cancelling stays with Dispatchers and Admins
if p_status = 'cancelled' then raise exception 'You do not have access to this action' using errcode = 'PT403';
end if;
end if;
-- Open and Staffed are set automatically in F7, never by hand
if p_status not in ('in_progress', 'completed', 'cancelled') then raise exception 'That status change is not allowed' using errcode = 'PT409';
end if;
-- Lock the row so two people can't change it at the same moment
perform 1
from public.jobs
where id = p_job_id for
update;
if not found then raise exception 'Not found' using errcode = 'PT404';
end if;
-- The trigger checks the move itself
update public.jobs
set status = p_status,
  updated_at = now()
where id = p_job_id;
end;
$$;
revoke execute on function public.set_job_status(bigint, text)
from public,
  anon;
grant execute on function public.set_job_status(bigint, text) to authenticated;
-- =========================================================
-- F7: Assignments
-- =========================================================
create table public.assignments (
  id bigint generated always as identity primary key,
  job_id bigint not null references public.jobs (id) on delete cascade,
  -- deleting a job removes its crew
  user_id uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (job_id, user_id) -- the same person can't be on a job twice
);
create index assignments_user_id_idx on public.assignments (user_id);
alter table public.assignments enable row level security;
-- ---------- Helpers (security definer, so they can look things up past RLS) ----------
-- Is the logged-in user on this job's crew?
create function public.is_job_member(p_job_id bigint) returns boolean language sql stable security definer
set search_path = '' as $$
select public.my_role() is not null
  and exists (
    select 1
    from public.assignments
    where job_id = p_job_id
      and user_id = (
        select auth.uid()
      )
  ) $$;
-- Does the logged-in user share any job with this person?
create function public.shares_job_with(p_user_id uuid) returns boolean language sql stable security definer
set search_path = '' as $$
select public.my_role() is not null
  and exists (
    select 1
    from public.assignments mine
      join public.assignments theirs on theirs.job_id = mine.job_id
    where mine.user_id = (
        select auth.uid()
      )
      and theirs.user_id = p_user_id
  ) $$;
-- ---------- Who can read what ----------
-- Workers and Supervisors can read the jobs they're assigned to
create policy "Crew can read their jobs" on public.jobs for
select to authenticated using (public.is_job_member(id));
-- Office roles see every crew. Crew members see their own jobs' crews.
create policy "Office and crew can read assignments" on public.assignments for
select to authenticated using (
    public.is_office()
    or public.is_job_member(job_id)
  );
-- Crew members can see the names and roles of people on their jobs
create policy "Crew can read crewmates' profiles" on public.profiles for
select to authenticated using (public.shares_job_with(id));
-- No insert, update, or delete policies on assignments:
-- changes only happen through the functions below.
-- ---------- Open <-> Staffed, kept in step with the crew ----------
create function public.sync_job_status(p_job_id bigint) returns void language plpgsql security definer
set search_path = '' as $$
declare v_status text;
v_needed int;
v_assigned int;
begin
select status,
  workers_needed into v_status,
  v_needed
from public.jobs
where id = p_job_id;
select count(*) into v_assigned
from public.assignments
where job_id = p_job_id;
if v_status = 'open'
and v_assigned >= v_needed then
update public.jobs
set status = 'staffed',
  updated_at = now()
where id = p_job_id;
elsif v_status = 'staffed'
and v_assigned < v_needed then
update public.jobs
set status = 'open',
  updated_at = now()
where id = p_job_id;
end if;
-- In Progress, Completed, and Cancelled never change here
end;
$$;
-- Internal only: the browser can't call this directly
revoke execute on function public.sync_job_status(bigint)
from public,
  anon,
  authenticated;
-- ---------- Assign workers ----------
create function public.assign_workers(p_job_id bigint, p_user_ids uuid []) returns void language plpgsql security definer
set search_path = '' as $$
declare v_job public.jobs;
v_assigned int;
v_valid int;
begin if not public.is_office() then raise exception 'You do not have access to this action' using errcode = 'PT403';
end if;
p_user_ids := array(
  select distinct unnest(p_user_ids)
);
if cardinality(p_user_ids) = 0 then raise exception 'Pick at least one person' using errcode = 'PT400';
end if;
-- Lock the job so two dispatchers can't overfill it at the same moment
select * into v_job
from public.jobs
where id = p_job_id for
update;
if not found then raise exception 'Not found' using errcode = 'PT404';
end if;
if v_job.status in ('completed', 'cancelled') then raise exception 'This job can no longer be changed' using errcode = 'PT409';
end if;
if exists (
  select 1
  from public.assignments
  where job_id = p_job_id
    and user_id = any (p_user_ids)
) then raise exception 'That person is already on this job' using errcode = 'PT409';
end if;
select count(*) into v_valid
from public.profiles
where id = any (p_user_ids)
  and is_active
  and role in ('field_worker', 'supervisor');
if v_valid <> cardinality(p_user_ids) then raise exception 'Only active Field Workers and Supervisors can be assigned' using errcode = 'PT400';
end if;
select count(*) into v_assigned
from public.assignments
where job_id = p_job_id;
if v_assigned >= v_job.workers_needed then raise exception 'Job is fully staffed. Increase workers needed to add more' using errcode = 'PT409';
elsif v_assigned + cardinality(p_user_ids) > v_job.workers_needed then raise exception 'Only % spot(s) left. Pick fewer people or increase workers needed',
v_job.workers_needed - v_assigned using errcode = 'PT409';
end if;
insert into public.assignments (job_id, user_id)
select p_job_id,
  unnest(p_user_ids);
perform public.sync_job_status(p_job_id);
end;
$$;
revoke execute on function public.assign_workers(bigint, uuid [])
from public,
  anon;
grant execute on function public.assign_workers(bigint, uuid []) to authenticated;
-- ---------- Remove a worker ----------
create function public.remove_assignment(p_assignment_id bigint) returns void language plpgsql security definer
set search_path = '' as $$
declare v_job_id bigint;
v_status text;
begin if not public.is_office() then raise exception 'You do not have access to this action' using errcode = 'PT403';
end if;
select job_id into v_job_id
from public.assignments
where id = p_assignment_id;
if not found then raise exception 'Not found' using errcode = 'PT404';
end if;
select status into v_status
from public.jobs
where id = v_job_id for
update;
if v_status in ('completed', 'cancelled') then raise exception 'This job can no longer be changed' using errcode = 'PT409';
end if;
delete from public.assignments
where id = p_assignment_id;
perform public.sync_job_status(v_job_id);
end;
$$;
revoke execute on function public.remove_assignment(bigint)
from public,
  anon;
grant execute on function public.remove_assignment(bigint) to authenticated;
-- ---------- Editing "workers needed" keeps the crew and status in step ----------
create function public.check_workers_needed() returns trigger language plpgsql security definer
set search_path = '' as $$
declare v_assigned int;
begin if new.workers_needed is distinct
from old.workers_needed then
select count(*) into v_assigned
from public.assignments
where job_id = new.id;
if new.workers_needed < v_assigned then raise exception 'Remove crew first: % people are assigned',
v_assigned using errcode = 'PT409';
end if;
if new.status = 'open'
and v_assigned >= new.workers_needed then new.status := 'staffed';
elsif new.status = 'staffed'
and v_assigned < new.workers_needed then new.status := 'open';
end if;
end if;
return new;
end;
$$;
create trigger jobs_check_workers_needed before
update on public.jobs for each row execute function public.check_workers_needed();
-- =========================================================
-- F9 and F11: Messages
-- Job threads (F9) and company announcements (F11) share this table.
-- A database that already has everything above only needs this section:
-- run from here to the end of the file in the SQL Editor.
-- =========================================================
create table public.messages (
  id bigint generated always as identity primary key,
  -- The job a message belongs to. Empty only for announcements.
  -- Deleting a job deletes its messages.
  job_id bigint references public.jobs (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  body text not null check (
    char_length(body) between 1 and 2000
    and btrim(body, E' \t\r\n') <> ''
  ),
  is_announcement boolean not null default false,
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A job message must have a job, and an announcement must not
  constraint messages_job_or_announcement check (is_announcement = (job_id is null))
);
-- A job's thread, in order
create index messages_job_id_created_at_idx on public.messages (job_id, created_at);
-- The announcements list, newest first
create index messages_announcements_idx on public.messages (created_at desc, id desc)
where is_announcement;
alter table public.messages enable row level security;
-- ---------- Announcements (F11) ----------
-- Everyone who is logged in and active can read announcements
create policy "Everyone can read announcements" on public.messages for
select to authenticated using (
    is_announcement
    and public.my_role() is not null
  );
-- Only Dispatchers and Admins post announcements, and only as themselves
create policy "Office can post announcements" on public.messages for
insert to authenticated with check (
    is_announcement
    and job_id is null
    and public.is_office()
    and author_id = (
      select auth.uid()
    )
  );
-- Only Dispatchers and Admins delete announcements. Nobody edits them.
create policy "Office can delete announcements" on public.messages for delete to authenticated using (
  is_announcement
  and public.is_office()
);
-- ---------- Job threads (F9) ----------
-- Dispatchers and Admins see every thread; crew members see their own jobs' threads.
-- Someone removed from a job stops seeing its thread; their old messages stay for the others.
create policy "Office and crew can read job threads" on public.messages for
select to authenticated using (
    not is_announcement
    and (
      public.is_office()
      or public.is_job_member(job_id)
    )
  );
-- The same people can post, as themselves, on a job of any status
create policy "Office and crew can post in job threads" on public.messages for
insert to authenticated with check (
    not is_announcement
    and author_id = (
      select auth.uid()
    )
    and (
      public.is_office()
      or public.is_job_member(job_id)
    )
  );
-- Authors edit their own job messages (only the text: see the grants below)
create policy "Authors can edit their job messages" on public.messages for
update to authenticated using (
    not is_announcement
    and author_id = (
      select auth.uid()
    )
    and (
      public.is_office()
      or public.is_job_member(job_id)
    )
  ) with check (
    author_id = (
      select auth.uid()
    )
  );
-- Authors delete their own job messages, and Admins delete any.
-- Dispatchers can't delete other people's messages.
create policy "Authors and Admins can delete job messages" on public.messages for delete to authenticated using (
  not is_announcement
  and (
    public.my_role() = 'admin'
    or (
      author_id = (
        select auth.uid()
      )
      and (
        public.is_office()
        or public.is_job_member(job_id)
      )
    )
  )
);
-- The browser may only send the text, the job, and whether it is an announcement.
-- author_id and the times are filled in by the database.
revoke
insert,
  update on public.messages
from authenticated,
  anon;
grant insert (job_id, body, is_announcement) on public.messages to authenticated;
grant update (body) on public.messages to authenticated;
-- Editing the text records when it was edited
create function public.mark_message_edited() returns trigger language plpgsql
set search_path = '' as $$ begin if new.body is distinct
from old.body then new.edited_at := now();
new.updated_at := now();
end if;
return new;
end;
$$;
create trigger messages_mark_edited before
update on public.messages for each row execute function public.mark_message_edited();
-- ---------- Lists with each author's name ----------
-- Field Workers can't read every profile (a Dispatcher's, or a crewmate removed from
-- the job), so these functions look the names up. Each checks who is asking first.
-- Both return the newest first. To get older ones, pass the oldest message you have.
create function public.list_announcements(
  p_before_created_at timestamptz default null,
  p_before_id bigint default null,
  p_limit int default 50
) returns table (
  id bigint,
  body text,
  created_at timestamptz,
  author_id uuid,
  author_name text,
  author_role text
) language plpgsql stable security definer
set search_path = '' as $$ begin if public.my_role() is null then raise exception 'Log in to see announcements' using errcode = 'PT403';
end if;
return query
select m.id,
  m.body,
  m.created_at,
  m.author_id,
  p.name,
  p.role
from public.messages m
  join public.profiles p on p.id = m.author_id
where m.is_announcement
  and (
    p_before_created_at is null
    or (m.created_at, m.id) < (
      p_before_created_at,
      coalesce(p_before_id, 9223372036854775807)
    )
  )
order by m.created_at desc,
  m.id desc
limit least(greatest(p_limit, 1), 100);
end;
$$;
revoke execute on function public.list_announcements(timestamptz, bigint, int)
from public,
  anon;
grant execute on function public.list_announcements(timestamptz, bigint, int) to authenticated;
create function public.list_job_messages(
  p_job_id bigint,
  p_before_created_at timestamptz default null,
  p_before_id bigint default null,
  p_limit int default 50
) returns table (
  id bigint,
  body text,
  created_at timestamptz,
  edited_at timestamptz,
  author_id uuid,
  author_name text,
  author_role text,
  author_is_active boolean
) language plpgsql stable security definer
set search_path = '' as $$ begin -- Not on the crew (or no such job): looks the same as a job that doesn't exist
  if not (
    public.is_office()
    or public.is_job_member(p_job_id)
  ) then raise exception 'Not found' using errcode = 'PT404';
end if;
return query
select m.id,
  m.body,
  m.created_at,
  m.edited_at,
  m.author_id,
  p.name,
  p.role,
  p.is_active
from public.messages m
  join public.profiles p on p.id = m.author_id
where m.job_id = p_job_id
  and not m.is_announcement
  and (
    p_before_created_at is null
    or (m.created_at, m.id) < (
      p_before_created_at,
      coalesce(p_before_id, 9223372036854775807)
    )
  )
order by m.created_at desc,
  m.id desc
limit least(greatest(p_limit, 1), 100);
end;
$$;
revoke execute on function public.list_job_messages(bigint, timestamptz, bigint, int)
from public,
  anon;
grant execute on function public.list_job_messages(bigint, timestamptz, bigint, int) to authenticated;
-- =========================================================
-- F10: Check-in and check-out
-- A database that already has everything above only needs this section:
-- run from here to the end of the file in the SQL Editor.
-- =========================================================
-- Times are stored on the assignment, so removing someone from a job removes them too.
alter table public.assignments
add column checked_in_at timestamptz,
  add column checked_out_at timestamptz,
  add constraint assignments_check_out_after_in check (
    checked_out_at is null
    or (
      checked_in_at is not null
      and checked_out_at > checked_in_at
    )
  );
-- Crew members read their jobs' crews, but not each other's times.
-- The times are read through job_check_ins() and my_check_ins() below.
revoke
select on public.assignments
from authenticated,
  anon;
grant select (id, job_id, user_id, created_at) on public.assignments to authenticated;
-- The company works in Mountain time. Job dates and times are in this time zone.
create function public.company_time_zone() returns text language sql immutable
set search_path = '' as $$
select 'America/Denver' $$;
-- Why someone can't check in to a job now, or null if they can.
-- Check-in is open from 1 hour before the start until the end (overnight jobs end the next day).
create function public.check_in_problem(
  p_status text,
  p_date date,
  p_start time,
  p_end time,
  p_now timestamptz
) returns text language sql stable
set search_path = '' as $$
select case
    when p_status = 'cancelled' then 'This job was cancelled'
    when p_status = 'completed' then 'This job is completed'
    when p_status not in ('open', 'staffed', 'in_progress') then 'Check-in is not open for this job'
    when p_now < (
      (p_date + p_start) at time zone public.company_time_zone()
    ) - interval '1 hour' then 'Check-in opens 1 hour before the start'
    when p_now >= (
      p_date + p_end + case
        when p_end < p_start then interval '1 day'
        else interval '0'
      end
    ) at time zone public.company_time_zone() then 'This job has ended'
  end $$;
revoke execute on function public.check_in_problem(text, date, time, time, timestamptz)
from public,
  anon,
  authenticated;
-- Check the logged-in user in. The time is always the database's own.
create function public.check_in(p_job_id bigint) returns timestamptz language plpgsql security definer
set search_path = '' as $$
declare v_assignment_id bigint;
v_checked_in_at timestamptz;
v_job public.jobs;
v_problem text;
begin if coalesce(
  public.my_role() not in ('field_worker', 'supervisor'),
  true
) then raise exception 'Only Field Workers and Supervisors check in' using errcode = 'PT403';
end if;
-- Locking the row makes a quick second tap wait, then see the first check-in
select id,
  checked_in_at into v_assignment_id,
  v_checked_in_at
from public.assignments
where job_id = p_job_id
  and user_id = (
    select auth.uid()
  ) for
update;
if not found then raise exception 'Not found' using errcode = 'PT404';
end if;
if v_checked_in_at is not null then raise exception 'You are already checked in' using errcode = 'PT409';
end if;
select * into v_job
from public.jobs
where id = p_job_id;
v_problem := public.check_in_problem(
  v_job.status,
  v_job.date,
  v_job.start_time,
  v_job.end_time,
  now()
);
if v_problem is not null then raise exception '%',
v_problem using errcode = 'PT422';
end if;
update public.assignments
set checked_in_at = now()
where id = v_assignment_id;
return now();
end;
$$;
revoke execute on function public.check_in(bigint)
from public,
  anon;
grant execute on function public.check_in(bigint) to authenticated;
-- Check the logged-in user out, once, after checking in. Allowed whatever the job's status.
create function public.check_out(p_job_id bigint) returns timestamptz language plpgsql security definer
set search_path = '' as $$
declare v_assignment_id bigint;
v_checked_in_at timestamptz;
v_checked_out_at timestamptz;
begin if coalesce(
  public.my_role() not in ('field_worker', 'supervisor'),
  true
) then raise exception 'Only Field Workers and Supervisors check out' using errcode = 'PT403';
end if;
select id,
  checked_in_at,
  checked_out_at into v_assignment_id,
  v_checked_in_at,
  v_checked_out_at
from public.assignments
where job_id = p_job_id
  and user_id = (
    select auth.uid()
  ) for
update;
if not found then raise exception 'Not found' using errcode = 'PT404';
end if;
if v_checked_in_at is null then raise exception 'You have not checked in' using errcode = 'PT409';
end if;
if v_checked_out_at is not null then raise exception 'You are already checked out' using errcode = 'PT409';
end if;
update public.assignments
set checked_out_at = now()
where id = v_assignment_id;
return now();
end;
$$;
revoke execute on function public.check_out(bigint)
from public,
  anon;
grant execute on function public.check_out(bigint) to authenticated;
-- A job's check-in times. Dispatchers, Admins, and Supervisors on the job see everyone's;
-- a Field Worker sees only their own.
create function public.job_check_ins(p_job_id bigint) returns table (
  user_id uuid,
  checked_in_at timestamptz,
  checked_out_at timestamptz
) language plpgsql stable security definer
set search_path = '' as $$ begin if not (
    public.is_office()
    or public.is_job_member(p_job_id)
  ) then raise exception 'Not found' using errcode = 'PT404';
end if;
return query
select a.user_id,
  a.checked_in_at,
  a.checked_out_at
from public.assignments a
where a.job_id = p_job_id
  and (
    public.is_office()
    or public.my_role() = 'supervisor'
    or a.user_id = (
      select auth.uid()
    )
  );
end;
$$;
revoke execute on function public.job_check_ins(bigint)
from public,
  anon;
grant execute on function public.job_check_ins(bigint) to authenticated;
-- The logged-in user's own check-in times on every job they're on (for My Jobs).
create function public.my_check_ins() returns table (
  job_id bigint,
  checked_in_at timestamptz,
  checked_out_at timestamptz
) language sql stable security definer
set search_path = '' as $$
select a.job_id,
  a.checked_in_at,
  a.checked_out_at
from public.assignments a
where a.user_id = (
    select auth.uid()
  )
  and public.my_role() is not null $$;
revoke execute on function public.my_check_ins()
from public,
  anon;
grant execute on function public.my_check_ins() to authenticated;
-- =========================================================
-- F3: Admin user management
-- =========================================================
-- True for active Admins only.
create function public.is_admin() returns boolean language sql stable security definer
set search_path = '' as $$
select coalesce(public.my_role() = 'admin', false) $$;
-- Users for the Users page (and the F7 picker): name, email, role, active.
-- Never phone numbers or passwords. Email lives in auth.users, so this
-- function (security definer) is the only way the browser can see it.
-- p_role: one role, or null for all. p_search: part of a name or email, or null.
create function public.list_users(
  p_role text default null,
  p_search text default null
) returns table (
  id uuid,
  name text,
  email text,
  role text,
  is_active boolean
) language plpgsql stable security definer
set search_path = '' as $$
declare v_pattern text;
begin if not public.is_office() then raise exception 'You do not have access to this action' using errcode = 'PT403';
end if;
-- Treat % and _ in the search box as plain letters, not wildcards
v_pattern := '%' || replace(
  replace(
    replace(coalesce(btrim(p_search), ''), '\', '\\'),
    '%',
    '\%'
  ),
  '_',
  '\_'
) || '%';
return query
select p.id,
  p.name,
  u.email::text,
  p.role,
  p.is_active
from public.profiles p
  join auth.users u on u.id = p.id
where (
    p_role is null
    or p.role = p_role
  )
  and (
    p.name ilike v_pattern
    or u.email ilike v_pattern
  )
order by lower(p.name),
  p.id;
end;
$$;
revoke execute on function public.list_users(text, text)
from public,
  anon;
grant execute on function public.list_users(text, text) to authenticated;
-- Change another user's role. Admins only.
create function public.set_user_role(p_user_id uuid, p_role text) returns void language plpgsql security definer
set search_path = '' as $$
declare v_old_role text;
v_active boolean;
begin -- Lock every Admin row first, so two Admins can't demote each other at the same moment.
-- After the wait, the checks below see the latest roles.
perform 1
from public.profiles
where role = 'admin' for
update;
if not public.is_admin() then raise exception 'You do not have access to this action' using errcode = 'PT403';
end if;
if p_role is null
or p_role not in (
  'admin',
  'dispatcher',
  'supervisor',
  'field_worker'
) then raise exception 'That is not a valid role' using errcode = 'PT400';
end if;
if p_user_id = (
  select auth.uid()
) then raise exception 'You cannot change your own role' using errcode = 'PT409';
end if;
select role,
  is_active into v_old_role,
  v_active
from public.profiles
where id = p_user_id for
update;
if not found then raise exception 'Not found' using errcode = 'PT404';
end if;
if v_old_role = p_role then return;
end if;
if v_old_role = 'admin'
and v_active
and (
  select count(*)
  from public.profiles
  where role = 'admin'
    and is_active
) <= 1 then raise exception 'At least one active Admin is required' using errcode = 'PT409';
end if;
update public.profiles
set role = p_role
where id = p_user_id;
-- (F7: when the job supervisor flag exists, clear it here if p_role is not 'supervisor'.)
-- Shows in Supabase under Logs > Postgres
raise log 'F3 role change: actor=% target=% old=% new=%',
(
  select auth.uid()
),
p_user_id,
v_old_role,
p_role;
end;
$$;
revoke execute on function public.set_user_role(uuid, text)
from public,
  anon;
grant execute on function public.set_user_role(uuid, text) to authenticated;
-- Deactivate or reactivate another user. Admins only.
-- A deactivated user's my_role() is null, so every policy treats them as logged out at once.
create function public.set_user_active(p_user_id uuid, p_is_active boolean) returns void language plpgsql security definer
set search_path = '' as $$
declare v_role text;
v_old_active boolean;
begin perform 1
from public.profiles
where role = 'admin' for
update;
if not public.is_admin() then raise exception 'You do not have access to this action' using errcode = 'PT403';
end if;
if p_is_active is null then raise exception 'Pick active or inactive' using errcode = 'PT400';
end if;
if p_user_id = (
  select auth.uid()
) then raise exception 'You cannot deactivate your own account' using errcode = 'PT409';
end if;
select role,
  is_active into v_role,
  v_old_active
from public.profiles
where id = p_user_id for
update;
if not found then raise exception 'Not found' using errcode = 'PT404';
end if;
if v_old_active = p_is_active then return;
end if;
if v_role = 'admin'
and not p_is_active
and (
  select count(*)
  from public.profiles
  where role = 'admin'
    and is_active
) <= 1 then raise exception 'At least one active Admin is required' using errcode = 'PT409';
end if;
update public.profiles
set is_active = p_is_active
where id = p_user_id;
raise log 'F3 status change: actor=% target=% old=% new=%',
(
  select auth.uid()
),
p_user_id,
v_old_active,
p_is_active;
end;
$$;
revoke execute on function public.set_user_active(uuid, boolean)
from public,
  anon;
grant execute on function public.set_user_active(uuid, boolean) to authenticated;
-- =========================================================
-- F7 (part 2): The job supervisor
-- One person on a crew can be marked as the job supervisor.
-- A database that already has everything above only needs this section:
-- run from here to the end of the file in the SQL Editor.
-- =========================================================
alter table public.assignments
add column is_job_supervisor boolean not null default false;
-- At most one job supervisor per job (FR-5)
create unique index assignments_one_supervisor_per_job on public.assignments (job_id)
where is_job_supervisor;
-- Crew members may see who the job supervisor is (F10 limited which columns they can read)
grant select (is_job_supervisor) on public.assignments to authenticated;
-- ---------- Assign workers, now with an optional job supervisor ----------
-- The new argument changes the function's signature, so the old one is dropped first.
-- p_supervisor_id: one of the people being assigned, or null to leave the supervisor as it is.
drop function public.assign_workers(bigint, uuid []);
create function public.assign_workers(
  p_job_id bigint,
  p_user_ids uuid [],
  p_supervisor_id uuid default null
) returns void language plpgsql security definer
set search_path = '' as $$
declare v_job public.jobs;
v_assigned int;
v_valid int;
begin if not public.is_office() then raise exception 'You do not have access to this action' using errcode = 'PT403';
end if;
p_user_ids := array(
  select distinct unnest(p_user_ids)
);
if cardinality(p_user_ids) = 0 then raise exception 'Pick at least one person' using errcode = 'PT400';
end if;
if p_supervisor_id is not null
and not p_supervisor_id = any (p_user_ids) then raise exception 'Pick the job supervisor from the people you are assigning' using errcode = 'PT400';
end if;
-- Lock the job so two dispatchers can't overfill it at the same moment
select * into v_job
from public.jobs
where id = p_job_id for
update;
if not found then raise exception 'Not found' using errcode = 'PT404';
end if;
if v_job.status in ('completed', 'cancelled') then raise exception 'This job can no longer be changed' using errcode = 'PT409';
end if;
if exists (
  select 1
  from public.assignments
  where job_id = p_job_id
    and user_id = any (p_user_ids)
) then raise exception 'That person is already on this job' using errcode = 'PT409';
end if;
select count(*) into v_valid
from public.profiles
where id = any (p_user_ids)
  and is_active
  and role in ('field_worker', 'supervisor');
if v_valid <> cardinality(p_user_ids) then raise exception 'Only active Field Workers and Supervisors can be assigned' using errcode = 'PT400';
end if;
if p_supervisor_id is not null
and not exists (
  select 1
  from public.profiles
  where id = p_supervisor_id
    and role = 'supervisor'
) then raise exception 'Only a Supervisor can be the job supervisor' using errcode = 'PT400';
end if;
select count(*) into v_assigned
from public.assignments
where job_id = p_job_id;
if v_assigned >= v_job.workers_needed then raise exception 'Job is fully staffed. Increase workers needed to add more' using errcode = 'PT409';
elsif v_assigned + cardinality(p_user_ids) > v_job.workers_needed then raise exception 'Only % spot(s) left. Pick fewer people or increase workers needed',
v_job.workers_needed - v_assigned using errcode = 'PT409';
end if;
-- A new job supervisor replaces the old one
if p_supervisor_id is not null then
update public.assignments
set is_job_supervisor = false
where job_id = p_job_id
  and is_job_supervisor;
end if;
insert into public.assignments (job_id, user_id, is_job_supervisor)
select p_job_id,
  u.id,
  u.id is not distinct from p_supervisor_id
from unnest(p_user_ids) as u(id);
perform public.sync_job_status(p_job_id);
-- Shows in Supabase under Logs > Postgres
raise log 'F7 assign: actor=% job=% users=% supervisor=%',
(
  select auth.uid()
),
p_job_id,
p_user_ids,
p_supervisor_id;
end;
$$;
revoke execute on function public.assign_workers(bigint, uuid [], uuid)
from public,
  anon;
grant execute on function public.assign_workers(bigint, uuid [], uuid) to authenticated;
-- ---------- Remove a worker (same as before, now logged) ----------
create or replace function public.remove_assignment(p_assignment_id bigint) returns void language plpgsql security definer
set search_path = '' as $$
declare v_job_id bigint;
v_user_id uuid;
v_status text;
begin if not public.is_office() then raise exception 'You do not have access to this action' using errcode = 'PT403';
end if;
select job_id,
  user_id into v_job_id,
  v_user_id
from public.assignments
where id = p_assignment_id;
if not found then raise exception 'Not found' using errcode = 'PT404';
end if;
select status into v_status
from public.jobs
where id = v_job_id for
update;
if v_status in ('completed', 'cancelled') then raise exception 'This job can no longer be changed' using errcode = 'PT409';
end if;
-- If this was the job supervisor, the job has no supervisor until another is picked (FR-7)
delete from public.assignments
where id = p_assignment_id;
perform public.sync_job_status(v_job_id);
raise log 'F7 remove: actor=% job=% user=%',
(
  select auth.uid()
),
v_job_id,
v_user_id;
end;
$$;
-- ---------- Make someone the job supervisor, or clear it ----------
-- Dispatchers and Admins only. Picking a new one clears the old one (FR-5).
create function public.set_job_supervisor(p_assignment_id bigint, p_is_job_supervisor boolean) returns void language plpgsql security definer
set search_path = '' as $$
declare v_job_id bigint;
v_user_id uuid;
v_status text;
begin if not public.is_office() then raise exception 'You do not have access to this action' using errcode = 'PT403';
end if;
if p_is_job_supervisor is null then raise exception 'Pick yes or no' using errcode = 'PT400';
end if;
select job_id,
  user_id into v_job_id,
  v_user_id
from public.assignments
where id = p_assignment_id;
if not found then raise exception 'Not found' using errcode = 'PT404';
end if;
-- Lock the job so two dispatchers can't pick two supervisors at the same moment
select status into v_status
from public.jobs
where id = v_job_id for
update;
if v_status in ('completed', 'cancelled') then raise exception 'This job can no longer be changed' using errcode = 'PT409';
end if;
if p_is_job_supervisor then if not exists (
  select 1
  from public.profiles
  where id = v_user_id
    and role = 'supervisor'
    and is_active
) then raise exception 'Only an active Supervisor can be the job supervisor' using errcode = 'PT400';
end if;
update public.assignments
set is_job_supervisor = false
where job_id = v_job_id
  and is_job_supervisor
  and id <> p_assignment_id;
end if;
update public.assignments
set is_job_supervisor = p_is_job_supervisor
where id = p_assignment_id;
raise log 'F7 job supervisor: actor=% job=% user=% is_job_supervisor=%',
(
  select auth.uid()
),
v_job_id,
v_user_id,
p_is_job_supervisor;
end;
$$;
revoke execute on function public.set_job_supervisor(bigint, boolean)
from public,
  anon;
grant execute on function public.set_job_supervisor(bigint, boolean) to authenticated;
-- ---------- A role change away from Supervisor clears the flag (FR-19) ----------
-- A trigger, so it works however the role is changed (F3's set_user_role or the dashboard).
-- The person stays on the crew; the job just has no supervisor until another is picked.
create function public.clear_job_supervisor_on_role_change() returns trigger language plpgsql security definer
set search_path = '' as $$ begin
update public.assignments
set is_job_supervisor = false
where user_id = new.id
  and is_job_supervisor;
return null;
end;
$$;
revoke execute on function public.clear_job_supervisor_on_role_change()
from public,
  anon,
  authenticated;
create trigger profiles_clear_job_supervisor
after
update of role on public.profiles for each row
  when (
    old.role = 'supervisor'
    and new.role is distinct
    from 'supervisor'
  ) execute function public.clear_job_supervisor_on_role_change();
