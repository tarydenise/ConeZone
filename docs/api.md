
# API Documentation

ConeZone has **no API server of its own**. The browser calls Supabase directly:

- **Supabase Auth** (`/auth/v1`) for accounts and sessions
- **PostgREST** (`/rest/v1`) for tables and database functions

The app uses the `@supabase/supabase-js` client from `src/lib/supabase.ts`. Every rule below is enforced in Postgres by Row Level Security, column grants, triggers, and functions, all defined in [`supabase/schema.sql`](../supabase/schema.sql). See [ADR-0003](adr/0003-database-is-the-security-boundary.md) for why.

**Contents:** [Conventions](#conventions) · [Auth](#auth) · [Tables](#tables) · [Database functions (RPC)](#database-functions-rpc) · [Triggers](#triggers-automatic-rules) · [Error codes](#error-codes) · [Pages](#pages)

## Conventions

| Item                     | Value                                                                                                                                   |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Base URL                 | `PUBLIC_SUPABASE_URL` (for example `https://<project-ref>.supabase.co`)                                                             |
| `apikey` header        | `PUBLIC_SUPABASE_PUBLISHABLE_KEY` on every request (public, safe in the browser)                                                      |
| `Authorization` header | `Bearer <access token>` from log in. Without it the caller is `anon` and can read nothing.                                          |
| Roles                    | `admin`, `dispatcher`, `supervisor`, `field_worker`                                                                             |
| "Office" roles           | `admin` and `dispatcher` (the `is_office()` helper)                                                                               |
| Job statuses             | `open`, `staffed`, `in_progress`, `completed`, `cancelled`                                                                    |
| Dates and times          | `date` as `YYYY-MM-DD`, times as `HH:MM:SS`, in the company's time zone ([ADR-0007](adr/0007-local-job-times-single-time-zone.md)) |
| Deactivated users        | Treated as logged out by every policy and function                                                                                      |

`supabase-js` adds both headers for you. The raw HTTP examples below show what it sends, which is handy for testing with `curl` or the browser's network tab.

## Auth

| Action          | supabase-js call                                                           | Notes                                                                                                                                                                           |
| --------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign up         | `supabase.auth.signUp({ email, password, options: { data: { name } } })` | A trigger (`handle_new_user`) creates the `profiles` row. New users are always `field_worker`. Email confirmation is off. Minimum password length is 8 (set in Supabase). |
| Log in          | `supabase.auth.signInWithPassword({ email, password })`                  | The app then reads the user's profile and signs them out again if `is_active` is false.                                                                                       |
| Current session | `supabase.auth.getSession()`                                             | Session is kept in local storage. `requireUser()` in `src/lib/auth.ts` wraps this for protected pages.                                                                      |
| Log out         | `supabase.auth.signOut()`                                                |                                                                                                                                                                                 |

Roles are changed by an Admin in the Supabase dashboard or with SQL (see `supabase/seed.sql`). There is no app endpoint for it yet (planned in F3).

## Tables

All tables have RLS turned on. Every policy applies to the `authenticated` role only.

### `profiles`

One row per user. `id` is the same as `auth.users.id`.

| Column         | Type            | Rules                                                         |
| -------------- | --------------- | ------------------------------------------------------------- |
| `id`         | `uuid`        | Primary key, references `auth.users`, deleted with the user |
| `name`       | `text`        | Required, 1 to 100 characters                                 |
| `role`       | `text`        | One of the four roles, default `field_worker`               |
| `is_active`  | `boolean`     | Default `true`                                              |
| `created_at` | `timestamptz` | Set by the database                                           |

| Operation              | Who                      | Policy                                                |
| ---------------------- | ------------------------ | ----------------------------------------------------- |
| Read                   | You                      | Your own row                                          |
| Read                   | Dispatcher, Admin        | Every row                                             |
| Read                   | Field Worker, Supervisor | People who share a job with you (`shares_job_with`) |
| Insert, update, delete | Nobody from the app      | No policies. Rows are made by the sign-up trigger.    |

```js
// Current user's profile
const { data: profile } = await supabase
  .from('profiles')
  .select('id, name, role, is_active')
  .eq('id', session.user.id)
  .single();

// People who can be assigned (office roles only; RLS returns just your own row otherwise)
const { data: people } = await supabase
  .from('profiles')
  .select('id, name, role')
  .eq('is_active', true)
  .in('role', ['field_worker', 'supervisor'])
  .order('name');
```

### `jobs`

| Column             | Type            | Rules                                                                                      | Writable from the app                                                    |
| ------------------ | --------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `id`             | `bigint`      | Generated identity                                                                         | No                                                                       |
| `title`          | `text`        | Required, 1 to 120 characters (spaces trimmed)                                             | Yes                                                                      |
| `client_name`    | `text`        | Optional, up to 120                                                                        | Yes                                                                      |
| `address`        | `text`        | Required, 1 to 200 (spaces trimmed)                                                        | Yes                                                                      |
| `date`           | `date`        | Required                                                                                   | Yes                                                                      |
| `start_time`     | `time`        | Required                                                                                   | Yes                                                                      |
| `end_time`       | `time`        | Required, not equal to `start_time`. Earlier than start means the job ends the next day. | Yes                                                                      |
| `workers_needed` | `integer`     | 1 to 50, default 1. Can't go below the current crew size.                                  | Yes                                                                      |
| `notes`          | `text`        | Optional, up to 2000                                                                       | Yes                                                                      |
| `status`         | `text`        | One of the five statuses, default `open`                                                 | **No.** Use [`set_job_status`](#set_job_statusp_job_id-p_status). |
| `created_by`     | `uuid`        | Defaults to the caller (`auth.uid()`)                                                    | **No**                                                             |
| `created_at`     | `timestamptz` | Set by the database                                                                        | No                                                                       |
| `updated_at`     | `timestamptz` | Default `now()`                                                                          | Update only                                                              |

Indexed on `(date, start_time)` for the job list.

| Operation | Who                      | Policy and rules                                                                         |
| --------- | ------------------------ | ---------------------------------------------------------------------------------------- |
| Read      | Dispatcher, Admin        | Every job                                                                                |
| Read      | Field Worker, Supervisor | Jobs they are assigned to (`is_job_member`)                                            |
| Insert    | Dispatcher, Admin        | Only the writable columns above. `created_by` must be the caller. Starts as `open`.  |
| Update    | Dispatcher, Admin        | Only the writable columns. Rejected with `PT409` if the job is completed or cancelled. |
| Delete    | Dispatcher, Admin        | Also deletes the job's assignments (cascade)                                             |

A job you may not read returns **no row**, the same as a job that doesn't exist.

```js
// Job board with crew counts (office roles)
const { data, error } = await supabase
  .from('jobs')
  .select('id, title, client_name, address, date, start_time, end_time, workers_needed, status, assignments(count)')
  .order('date')
  .order('start_time');

// Create
const { data, error } = await supabase
  .from('jobs')
  .insert({ title, client_name, address, date, start_time, end_time, workers_needed, notes })
  .select('id')
  .single();

// Edit
const { error } = await supabase
  .from('jobs')
  .update({ title, address, workers_needed, updated_at: new Date().toISOString() })
  .eq('id', jobId)
  .select('id')
  .maybeSingle();

// Delete
const { error } = await supabase.from('jobs').delete().eq('id', jobId).select('id').maybeSingle();
```

Raw HTTP equivalent of the read:

```http
GET /rest/v1/jobs?select=id,title,status,assignments(count)&order=date.asc,start_time.asc
apikey: <publishable key>
Authorization: Bearer <access token>
```

### `assignments`

Connects people to jobs (the crew).

| Column         | Type            | Rules                                     |
| -------------- | --------------- | ----------------------------------------- |
| `id`         | `bigint`      | Generated identity                        |
| `job_id`     | `bigint`      | References `jobs`, deleted with the job |
| `user_id`    | `uuid`        | References `profiles`                   |
| `created_at` | `timestamptz` | Set by the database                       |

`(job_id, user_id)` is unique. Indexed on `user_id` for My Jobs.

| Operation              | Who                      | Policy                                                                                                                                  |
| ---------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Read                   | Dispatcher, Admin        | Every row                                                                                                                               |
| Read                   | Field Worker, Supervisor | Rows for jobs they are on (so they see their crewmates)                                                                                 |
| Insert, update, delete | Nobody directly          | No policies. Use [`assign_workers`](#assign_workersp_job_id-p_user_ids) and [`remove_assignment`](#remove_assignmentp_assignment_id). |

```js
// Crew for one job, with names
const { data } = await supabase
  .from('assignments')
  .select('id, user_id, profiles(name, role, is_active)')
  .eq('job_id', jobId);

// My Jobs: my assignments with their jobs
const { data } = await supabase
  .from('assignments')
  .select('jobs(id, title, address, date, start_time, end_time, status)')
  .eq('user_id', user.id);
```

## Database functions (RPC)

Called with `supabase.rpc(name, args)`, which sends `POST /rest/v1/rpc/<name>` with the arguments as a JSON body. All three:

- run as `security definer` and check the caller's role first. `assign_workers` and `remove_assignment` are for Dispatchers and Admins only. `set_job_status` also lets a Supervisor on the job's crew start or complete it.
- lock the job row so two people can't change it at the same moment
- run as one transaction: either everything happens or nothing does
- return no data. On failure, `error.code` and `error.message` describe the problem ([error codes](#error-codes)).

Why these are functions and not plain table writes: [ADR-0004](adr/0004-database-functions-for-multi-step-writes.md).

### `set_job_status(p_job_id, p_status)`

The only way to change a job's status by hand. Dispatchers and Admins can use it on any job. A Supervisor can use it only on a job they are assigned to, and only to set `in_progress` or `completed`.

| Argument     | Type       | Description                                      |
| ------------ | ---------- | ------------------------------------------------ |
| `p_job_id` | `bigint` | The job                                          |
| `p_status` | `text`   | `in_progress`, `completed`, or `cancelled` |

Allowed moves: Open or Staffed to In Progress; In Progress to Completed; Open, Staffed, or In Progress to Cancelled. Open and Staffed are set automatically and can't be chosen here.

| Error     | When                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------- |
| `PT403` | Caller is a Field Worker (or inactive), or a Supervisor trying to set `cancelled`                           |
| `PT404` | No job with that id, or a Supervisor who is not on that job's crew (looks the same as a missing job)          |
| `PT409` | `p_status` is `open` or `staffed`, the move isn't allowed, or the job is already completed or cancelled |

```js
const { error } = await supabase.rpc('set_job_status', { p_job_id: 5, p_status: 'in_progress' });
```

```http
POST /rest/v1/rpc/set_job_status
apikey: <publishable key>
Authorization: Bearer <access token>
Content-Type: application/json

{ "p_job_id": 5, "p_status": "in_progress" }
```

### `assign_workers(p_job_id, p_user_ids)`

Adds one or more people to a job's crew, then sets the job to Staffed if the crew is now full.

| Argument       | Type       | Description                                        |
| -------------- | ---------- | -------------------------------------------------- |
| `p_job_id`   | `bigint` | The job                                            |
| `p_user_ids` | `uuid[]` | People to add. Duplicates in the list are ignored. |

Checks, in order:

| Error     | Message (shown to the user)                                       | When                                                    |
| --------- | ----------------------------------------------------------------- | ------------------------------------------------------- |
| `PT403` | You do not have access to this action                             | Caller is not a Dispatcher or Admin                     |
| `PT400` | Pick at least one person                                          | Empty list                                              |
| `PT404` | Not found                                                         | No job with that id                                     |
| `PT409` | This job can no longer be changed                                 | Job is completed or cancelled                           |
| `PT409` | That person is already on this job                                | Someone in the list is already assigned                 |
| `PT400` | Only active Field Workers and Supervisors can be assigned         | Someone is inactive, an office role, or not a real user |
| `PT409` | Job is fully staffed. Increase workers needed to add more         | Crew is already full                                    |
| `PT409` | Only N spot(s) left. Pick fewer people or increase workers needed | Adding everyone would overfill the job                  |

```js
const { error } = await supabase.rpc('assign_workers', {
  p_job_id: 5,
  p_user_ids: ['7c1e...-a1', '9f42...-b2']
});
```

### `remove_assignment(p_assignment_id)`

Removes one person from a crew, then sets the job back to Open if it is no longer full.

| Argument            | Type       | Description                                        |
| ------------------- | ---------- | -------------------------------------------------- |
| `p_assignment_id` | `bigint` | The `assignments.id` to remove (not the user id) |

| Error     | When                                |
| --------- | ----------------------------------- |
| `PT403` | Caller is not a Dispatcher or Admin |
| `PT404` | No assignment with that id          |
| `PT409` | The job is completed or cancelled   |

```js
const { error } = await supabase.rpc('remove_assignment', { p_assignment_id: 12 });
```

### Internal helpers (not callable as actions)

| Function                     | Returns                                                | Used by                                                                              |
| ---------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `my_role()`                | Caller's role, or `null` if logged out or inactive   | Every policy                                                                         |
| `is_office()`              | `true` for active Dispatchers and Admins             | Policies and the functions above                                                     |
| `is_job_member(job_id)`    | `true` if the caller is on that job's crew           | Job and assignment read policies, and the Supervisor check in `set_job_status`     |
| `shares_job_with(user_id)` | `true` if the caller shares any job with that person | Profile read policy                                                                  |
| `sync_job_status(job_id)`  | Nothing. Flips Open and Staffed to match crew size.    | `assign_workers`, `remove_assignment`. Execute is revoked from all client roles. |

## Triggers (automatic rules)

| Trigger                       | On                       | What it does                                                                                                                                       |
| ----------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `on_auth_user_created`      | Insert on `auth.users` | Creates the `profiles` row with the sign-up name (or the part of the email before `@`) and role `field_worker`                               |
| `jobs_protect_final`        | Update on `jobs`       | Rejects any change to a completed or cancelled job, and any status move not in the [lifecycle](architecture.md#4-job-status-lifecycle) (`PT409`)  |
| `jobs_check_workers_needed` | Update on `jobs`       | When `workers_needed` changes: rejects a value below the current crew size ("Remove crew first", `PT409`), and flips Open and Staffed to match |

## Error codes

`supabase-js` returns `{ data, error }`. Check `error.code`:

| Code      | HTTP       | Meaning                                                                                                          | Typical UI response                      |
| --------- | ---------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `PT400` | 400        | Bad input (no one picked, or someone who can't be assigned)                                                      | Shows `error.message`                  |
| `PT403` | 403        | Your role can't do this                                                                                          | Shows `error.message`                  |
| `PT404` | 404        | Not found                                                                                                        | Shows the Not found state                |
| `PT409` | 409        | Not allowed right now: final job, invalid status move, already on the job, fully staffed, or "remove crew first" | Shows `error.message`                  |
| `42501` | 401 or 403 | A direct write blocked by RLS or column grants                                                                   | "You do not have permission to do this." |
| `23514` | 400        | A field broke a check constraint (length, range, or equal start and end times)                                   | "Some job details are invalid..."        |
| `23505` | 409        | Duplicate (unique constraint)                                                                                    | Generic save error                       |

The `PTxxx` codes are a PostgREST feature: raising `errcode = 'PT409'` makes the API answer with HTTP 409 ([ADR-0006](adr/0006-pt-error-codes.md)).

## Pages

The site's own URLs. Every page is static HTML. The island on each page checks the session and role in the browser.

| Path                | Shows                             | Who                                 | If not allowed          |
| ------------------- | --------------------------------- | ----------------------------------- | ----------------------- |
| `/login`          | Log in form                       | Anyone                              | Logged-in users go home |
| `/signup`         | Create account form               | Anyone                              | Logged-in users go home |
| `/`               | Sends you to your home page       | Logged in                           | `/login`              |
| `/jobs`           | All jobs with crew counts         | Dispatcher, Admin                   | Access denied           |
| `/jobs/new`       | New job form                      | Dispatcher, Admin                   | Access denied           |
| `/jobs/view?id=5` | Job details, crew, status, delete | Dispatcher, Admin, or a crew member | Not found               |
| `/jobs/edit?id=5` | Edit job form                     | Dispatcher, Admin                   | Access denied           |
| `/my-jobs`        | Your upcoming jobs                | Logged in                           | `/login`              |
| any other path      | Not found page (`404.html`)     | Anyone                              |                         |

Which roles may open each page is listed once in `src/lib/pageAccess.ts` (`PAGE_ACCESS`), and a unit test fails if a page has no rule. Home is `/my-jobs` for Field Workers and Supervisors and `/jobs` for Dispatchers and Admins. Logged-out visitors to a protected page are sent to `/login?redirectTo=<page>` and returned there after logging in. Why job pages use `?id=`: [ADR-0005](adr/0005-query-string-job-routes.md).
