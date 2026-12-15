# Architecture

ConeZone is a **static website with no app server**. Astro builds every page to plain HTML ahead of time. Small Svelte 5 islands run in the browser, check who is logged in, and talk to Supabase directly. Supabase provides login (Auth), the database (Postgres), and a REST API. Row Level Security and database functions in Postgres decide who can see and change what.

The reasons behind each choice are in the [Architecture Decision Records](adr/index.md).

> The diagrams below are written in [Mermaid](https://mermaid.js.org/). GitHub draws them automatically when you view this file. In VS Code, install the "Markdown Preview Mermaid Support" extension to see them in the preview. The `%%{init: ...}%%` line at the top of each diagram sets plain black-and-white styling and square (elbow) connectors.

## 1. System overview

![1796889714924](image/architecture/1796889714924.png)

**Key points**

- **Nothing on Netlify runs code.** It only serves files. All data access goes from the browser to Supabase.
- **The publishable key is public.** It identifies the project, not the user. The user's JWT (from Auth) tells Postgres who is asking, and RLS uses it through `auth.uid()`.
- **UI role checks are for convenience.** `src/lib/permissions.ts` hides buttons and `src/lib/auth.ts` redirects, but the database enforces every rule ([ADR-0003](adr/0003-database-is-the-security-boundary.md)).

## 2. Code structure

![1796889962439](image/architecture/1796889962439.png)

| Folder             | Holds                                  | Rule                                                               |
| ------------------ | -------------------------------------- | ------------------------------------------------------------------ |
| `src/pages`      | One `.astro` file per URL            | No data loading here: it runs at build time, before anyone logs in |
| `src/layouts`    | Page frames                            | Every protected page uses `AppLayout`                            |
| `src/components` | Svelte islands                         | Screens load data; shared components get data through props        |
| `src/lib`        | Logic with no UI                       | Pure functions where possible, with a `*.test.ts` beside them    |
| `supabase`       | `schema.sql`, `seed.sql`           | The only place security rules live                                 |
| `e2e`            | Playwright tests and the Supabase mock | Run against the built site                                         |

## 3. Data model

![1796889749882](image/architecture/1796889749882.png)

The diagram shows the main columns only. `profiles.id` is the same id as the user's login (`auth.users`). `assignments` has a unique `(job_id, user_id)` pair, so a person can't be on the same job twice. Full column rules are in the [API documentation](api.md#tables). `messages` holds both job threads and announcements: a message with no job is an announcement. Check-in and check-out times are stored on the assignment.

## 4. Job status lifecycle

![1796889774410](image/architecture/1796889774410.png)

- **Manual moves** (to In progress, Completed, or Cancelled) go through `set_job_status`. Dispatchers and Admins can make any of them. A Supervisor on the job's crew can start or complete it, but not cancel it.
- **Open and Staffed** are never set by hand. `sync_job_status` and the `check_workers_needed` trigger keep them in step with the crew size.
- **Completed and Cancelled are final.** The `protect_final_jobs` trigger rejects any change to a final job with `PT409`.

## 5. Request flows

### Logging in and opening a protected page

![1796889984970](image/architecture/1796889984970.png)

### Assigning workers (a database function)

![1796889999732](image/architecture/1796889999732.png)

## 6. Build, test, and deploy pipeline

![1796890015272](image/architecture/1796890015272.png)

The database is not part of this pipeline: schema changes are run by hand in the Supabase SQL Editor. Details: [ADR-0008](adr/0008-testing-and-ci.md) (testing and CI) and [deployment.md](deployment.md).

## 7. Security summary

| Threat                                                    | Defense                                                                                                                                                                        |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Someone calls the API directly with the public key        | RLS on every table; all policies are `to authenticated`; default deny                                                                                                        |
| A Field Worker edits a job's `status` or `created_by` | Column grants allow only the editable columns; status changes only through `set_job_status`, which allows office roles and, for start and complete, a Supervisor on that job |
| Two dispatchers overfill a job at once                    | `assign_workers` locks the job row before counting                                                                                                                           |
| A deactivated user keeps using an old session             | `my_role()` returns `null` for inactive users, so every policy and function denies them                                                                                    |
| A worker guesses another job's id                         | RLS returns no row, which looks the same as "not found"                                                                                                                        |
| Notes containing HTML or script                           | Rendered as text in Svelte, never with `{@html}`                                                                                                                             |
| Login redirect to another site                            | `redirectTo` is only followed when it is a path on this site (tested in E2E)                                                                                                 |
| Secret keys leak                                          | Only the publishable key is in the browser; `.env` is git-ignored; the service role key is never used by the app                                                             |
