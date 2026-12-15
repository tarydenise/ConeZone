# ConeZone

A job board and crew communication web app for a traffic control company. Dispatchers post and staff jobs, supervisors run the site, and field workers see their jobs, check in, and message about them.

## Team Members

| Name                 | Role / Focus | GitHub        |
| -------------------- | ------------ | ------------- |
| Tary-Denise Tupouata | Lead         | @Tarydenise   |
| Landon Thomas Stucki | Contributor  | @landonstucki |

## Project Description

ConeZone is a job board and crew app for a traffic control company. Dispatchers post jobs, assign field workers and supervisors, and track each job's status. Workers log in on their phones and see only the jobs they're assigned to.

ConeZone is built with a **static rendering architecture**. Astro builds every page to plain HTML ahead of time, small Svelte 5 islands handle the interactive parts in the browser, and Supabase provides login and a PostgreSQL database. There is no app server: Row Level Security policies and database functions decide who can see and change what.

See the full specification in [docs/SPEC.md](docs/SPEC.md).

**Live demo:** [conezone-main.netlify.app](https://conezone-main.netlify.app/)

## Documentation

- [Architecture](docs/architecture.md): diagrams of the system, data model, and request flows
- [API](docs/api.md): Supabase tables, database functions, and error codes
- [Deployment](docs/deployment.md): Supabase and Netlify setup, CI/CD, and rollback
- [Architecture Decision Records](docs/adr/index.md): why we chose this stack and design
- [All docs](docs/index.md)

## User Roles and Permissions

Permissions are enforced in the interface and on the server.

| Action                      | Field Worker | Supervisor             | Dispatcher | Admin   |
| --------------------------- | ------------ | ---------------------- | ---------- | ------- |
| View own assigned jobs      | Yes          | Yes                    | Yes        | Yes     |
| View all jobs               | No           | No                     | Yes        | Yes     |
| Create / edit / delete jobs | No           | Status only (own jobs) | Yes        | Yes     |
| Assign workers to jobs      | No           | No                     | Yes        | Yes     |
| Post in a job thread        | Own jobs     | Own jobs               | Any job    | Any job |
| Post announcements          | No           | No                     | Yes        | Yes     |
| Check in / out              | Own jobs     | Own jobs               | No         | No      |
| View check-in log           | No           | Own jobs               | Yes        | Yes     |
| Manage users and roles      | No           | No                     | No         | Yes     |

**In this prototype:** Supervisors can start and complete jobs they're assigned to, and only Dispatchers and Admins can cancel. A Supervisor sees the check-in log of the jobs they are assigned to. In a job thread, people edit and delete their own messages, and only Admins delete other people's.

**How permissions are enforced:** the database is the security boundary. Every table has Row Level Security, so each user can only read the rows their role allows, and jobs a worker isn't assigned to simply don't come back. Changing a job's status or crew is only possible through database functions that check the user's role first. The interface also hides buttons each role can't use, but that's only for convenience.

**When access is denied:**

| Situation                                      | What happens                                                                         |
| ---------------------------------------------- | ------------------------------------------------------------------------------------ |
| Not logged in, or account deactivated          | Sent to Login. The database treats a deactivated user as logged out.                 |
| Your role can't do this                        | `PT403` "You do not have access to this action". Pages show Access denied.         |
| A job you're not on, or one that doesn't exist | `PT404` "Not found". It's the same answer either way, so job ids can't be guessed. |

**Adding a new action or page:**

1. Add the action and its roles to `PERMISSIONS` in `src/lib/permissions.ts`, and add the same row to `EXPECTED` in `permissions.test.ts`.
2. Add the page to `PAGE_ACCESS` in `src/lib/pageAccess.ts`. The tests fail until you do.
3. In the page's component, call `requireAction('your.action')` and show `AccessDenied` when it isn't allowed.
4. Enforce the same rule in the database, with an RLS policy or a check at the top of the database function. The interface check alone is not security.

## Setup and Installation

**You need:** Node.js 22 or newer and a free Supabase project.

1. Clone the repo and switch to the `bakeoff-2` branch.
2. Install packages:

   npm install
3. Copy `.env.example` to `.env` and fill in your Supabase **Project URL** and **Publishable key** (Supabase: Project Settings, then API Keys).
4. Start the app:

   npm run dev
5. Open http://localhost:4321.

### Database setup (Supabase)

1. In Supabase, go to Authentication > Sign In / Providers > Email. Turn off **Confirm email** and set the minimum password length to 8.
2. Open the SQL Editor and run `supabase/schema.sql`.
3. Create the test users in Authentication > Users > Add user (password `Password123!`, Auto Confirm on), then run `supabase/seed.sql`.
4. For password reset emails, go to Authentication > URL Configuration. Set **Site URL** to the deployed site, and add `http://localhost:4321/reset-password` and `https://<your-site>/reset-password` to **Redirect URLs**. Without this the email's link goes to the wrong page.

**Database set up before a feature was added?** Run only that feature's section of `supabase/schema.sql` (each starts with a heading such as "F9 and F11: Messages" or "F10: Check-in and check-out" and runs to the next one), then regenerate the database types (below). The sample announcements are the last statement in `supabase/seed.sql`.

### Test users (development only)

| Role         | Email                    |
| ------------ | ------------------------ |
| Admin        | admin@conezone.test      |
| Dispatcher   | dispatcher@conezone.test |
| Supervisor   | supervisor@conezone.test |
| Field Worker | worker@conezone.test     |
| Field Worker | worker2@conezone.test    |
| Field Worker | worker3@conezone.test    |

### Tests and Type Checks

    npm test             # unit tests (Vitest)
    npm run typecheck    # strict TypeScript check
    npm run test:e2e     # end-to-end tests (Playwright); first time: npx playwright install chromium

All of these run automatically on every pull request.

    npm run typecheck

Run both before you push. 'npm run typecheck' runs 'astro check', which finds type errors in '.ts.', '.astro' and '.svelte' files. The project uses strict Typescript, so 'any' is not allowed.

### Database types

`src/lib/database.types.ts` is generated from the Supabase database. Don't edit it by hand. After changing `supabase/schema.sql`, regenerate it:

    npx supabase login
    npx supabase gen types typescript --remote=YOUR_PROJECT_ID --schema public | Out-File -Encoding utf8 src/lib/database.types.ts

## API Documentation

ConeZone has no server of its own. The browser talks to Supabase directly with `@supabase/supabase-js`, and the database enforces every rule. The full schema is in `supabase/schema.sql`.

Full reference, with examples and every error case: [docs/api.md](docs/api.md).

### Pages

| Path                    | Shows                                                                   | Who                                             |
| ----------------------- | ----------------------------------------------------------------------- | ----------------------------------------------- |
| `/login`, `/signup` | Log in, create account                                                  | Anyone                                          |
| `/forgot-password`    | Ask for a password reset email                                          | Anyone                                          |
| `/reset-password`     | Choose a new password (opens only from the reset email's link)          | Anyone with the link                            |
| `/`                   | Sends you to your home page                                             | Logged in                                       |
| `/jobs`               | All jobs with staffed counts                                            | Dispatcher, Admin                               |
| `/jobs/new`           | New job form                                                            | Dispatcher, Admin                               |
| `/jobs/view?id=5`     | Job details, crew, check-in, and the job's messages                     | Dispatcher, Admin, or someone on the job's crew |
| `/jobs/edit?id=5`     | Edit job form                                                           | Dispatcher, Admin                               |
| `/my-jobs`            | Your upcoming jobs, with Check in on today's                            | Logged in                                       |
| `/announcements`      | Company announcements; Dispatchers and Admins also post and delete them | Logged in                                       |
| `/users`              | Find users, change roles, deactivate and reactivate                     | Admin                                           |
| `/profile`            | Edit your name, phone, certifications, and password                     | Logged in                                       |

### Tables

| Table           | Read                                                                                                                | Write                                                                                                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles`    | Your own; Dispatchers and Admins see everyone; crew members see each other                                          | Users update their own name; `set_user_role` and `set_user_active` are Admin-only                                                                                                                                            |
| `profile_details` | Your own private phone and certifications                                                                             | Only through `update_my_profile`                                                                                                                                                              |
| `jobs`        | Dispatchers and Admins see all; crew members see their jobs                                                         | Dispatchers and Admins create, edit details, and delete. `status` can't be written directly.                                                                                              |
| `assignments` | Dispatchers and Admins see all; crew members see their jobs' crews. Check-in times only through the functions below | Only through the functions below                                                                                                                                                            |
| `messages`    | Announcements (no job): everyone. Job messages: Dispatchers, Admins, and the job's crew                             | Announcements: Dispatchers and Admins post and delete. Job messages: the same people post; authors edit the text and delete; Admins delete any. The database fills in the author and times. |

`messages` holds both job threads (F9) and announcements (F11): a message without a job is an announcement. Read them through the functions below, which add each author's name.

### Database functions (`supabase.rpc`)

| Function                                                                   | Purpose                                                                                                                                                              | Who                                                    | Errors                     |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | -------------------------- |
| `update_my_profile(p_name, p_phone, p_certifications)` | Atomically update your own public name and private details | Logged in | Invalid fields are rejected |
| `set_job_status(p_job_id, p_status)`                                     | Change status to `in_progress`, `completed`, or `cancelled`                                                                                                    | Dispatcher, Admin; Supervisor on own jobs (not cancel) | PT403, PT404, PT409        |
| `assign_workers(p_job_id, p_user_ids)`                                   | Add workers to a job and update Open/Staffed                                                                                                                         | Dispatcher, Admin                                      | PT400, PT403, PT404, PT409 |
| `remove_assignment(p_assignment_id)`                                     | Remove a worker and update Open/Staffed                                                                                                                              | Dispatcher, Admin                                      | PT403, PT404, PT409        |
| `list_announcements(p_before_created_at, p_before_id, p_limit)`          | Announcements, newest first, with author name and role. Pass the oldest one you have for the ones before it                                                          | Logged in                                              | PT403                      |
| `list_job_messages(p_job_id, p_before_created_at, p_before_id, p_limit)` | A job's messages, newest first, with author name, role, and whether they're active                                                                                   | Dispatcher, Admin, or the job's crew                   | PT404                      |
| `check_in(p_job_id)`                                                     | Check yourself in with the database's time. Open from 1 hour before the start until the end (overnight jobs end the next day), on Open, Staffed, or In Progress jobs | Field Worker or Supervisor on the crew                 | PT403, PT404, PT409, PT422 |
| `check_out(p_job_id)`                                                    | Check yourself out with the database's time, once, after checking in (any status)                                                                                    | Field Worker or Supervisor on the crew                 | PT403, PT404, PT409        |
| `job_check_ins(p_job_id)`                                                | Check-in and check-out times: everyone's for Dispatchers, Admins, and the job's Supervisors; only your own for Field Workers                                         | Dispatcher, Admin, or the job's crew                   | PT404                      |
| `my_check_ins()`                                                         | Your own times on every job you're on                                                                                                                                | Logged in                                              |                            |
| `list_users(p_role, p_search)`                                           | Users with name, email, role, and active status (never phone or password). Both arguments are optional: one role, and part of a name or email (any case)             | Dispatcher, Admin                                      | PT403                      |
| `set_user_role(p_user_id, p_role)`                                       | Change another user's role. Takes effect on their next request                                                                                                       | Admin                                                  | PT400, PT403, PT404, PT409 |
| `set_user_active(p_user_id, p_is_active)`                                | Deactivate or reactivate another user. A deactivated user is logged out everywhere at once                                                                           | Admin                                                  | PT400, PT403, PT404, PT409 |

### Error codes

| Code      | Meaning                                                                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PT400` | Bad input (for example, no one picked, or someone who can't be assigned)                                                                                      |
| `PT403` | Your role can't do this                                                                                                                                       |
| `PT404` | Not found                                                                                                                                                     |
| `PT409` | Not allowed right now: final job, invalid status change, already on the job, fully staffed, "remove crew first", already checked in or out, not checked in, changing your own role or status, or "At least one active Admin is required" |
| `PT422` | Check-in is closed: too early, the job has ended, or it is Cancelled or Completed                                                                             |
| `42501` | Direct write blocked by the database's permissions                                                                                                            |
| `23514` | A field broke a database rule (length, range, or equal start and end times)                                                                                   |

A job you aren't allowed to see returns no row, so it looks exactly like a job that doesn't exist.

## Known Issues and Future Improvements

- Every protected page shows "Loading..." briefly, because the login check runs in the browser after the static page loads.
- Job dates and times are entered and shown as plain local times, and assume everyone is in the company's time zone (Mountain). Check-in times are shown in Mountain time, and the database checks the check-in window in Mountain time.
- The job supervisor flag and Supervisor status changes are not built, so only Dispatchers and Admins change status.
- Roles and deactivation are managed in the Supabase dashboard. There is no admin screen.
- Search and filters are built on the job board.
- A worker who forgets to check out stays checked in; nobody can correct check-in times from the app.
- Messages, announcements, and check-ins appear when a page loads; there are no live updates.
- Email confirmation is turned off for the prototype.
- Password reset emails come from Supabase's built-in email service, which sends only a few an hour and may land in spam. Real use needs a custom SMTP provider (Authentication > Emails).
- The test users' `.test` email addresses can't receive email, so try password reset with an account that has a real address.
- The job list loads every job at once (no pagination).
- The phone menu for Dispatchers and Admins does not trap keyboard focus.
- The edit time (`updated_at`) is set by the browser, not the database.

## Feature Plans

The full MVP list is in [docs/feature-inventory.md](docs/feature-inventory.md). Build order and dependencies are in [docs/plans/README.md](docs/plans/README.md).

| ID  | Feature                                                                            | Status  |
| --- | ---------------------------------------------------------------------------------- | ------- |
| F1  | [Auth basics](docs/plans/F1-auth-basics.md)                                         | Planned |
| F2  | [RBAC enforcement](docs/plans/F2-rbac-enforcement.md)                               | Planned |
| F3  | [Admin user management](docs/plans/F3-admin-user-management.md)                     | Planned |
| F4  | [App shell and responsive navigation](docs/plans/F4-app-shell-responsive-nav.md)    | Planned |
| F5  | [Profile management](docs/plans/F5-profile-management.md)                           | Built |
| F6  | [Job CRUD and status](docs/plans/F6-job-crud.md)                                    | Planned |
| F7  | [Job assignments, staffing, and My Jobs](docs/plans/F7-job-assignments-staffing.md) | Planned |
| F8  | [Job board search and filters](docs/plans/F8-job-board-search-filters.md)           | Built |
| F9  | [Job message threads](docs/plans/F9-job-message-threads.md)                         | Built   |
| F10 | [Check-in and check-out](docs/plans/F10-check-in-out.md)                            | Built   |
| F11 | [Announcements](docs/plans/F11-announcements.md)                                    | Built   |

Each feature has its own plan in [docs/plans](docs/plans).

| ID  | Feature                                                                          | Status  |
| --- | -------------------------------------------------------------------------------- | ------- |
| 3.3 | [Job Assignments and Staffing Status](docs/plans/3.3-job-assignments-staffing.md) | Planned |

## Team Workflow

- **Branches:** `main` is always working. Do work on a branch named `feature/<short-name>` and merge with a pull request.
- **Commits:** small and meaningful, with a message that says what changed.
- **Pull requests:** at least one teammate reviews before merging. Link the related issue or plan.
- **Project board:** track tasks in GitHub Projects (Backlog, This Sprint, In Progress, Review, Done).
- **Sprints:** one weekly goal. Planning and retro notes go in [docs/retros](docs/retros).
