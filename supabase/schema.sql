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
    notes,
    updated_at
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
create function public.set_job_status(p_job_id bigint, p_status text) returns void language plpgsql security definer
set search_path = '' as $$ begin if not public.is_office() then raise exception 'You do not have access to this action' using errcode = 'PT403';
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