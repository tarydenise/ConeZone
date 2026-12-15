# Deployment

ConeZone deploys in two separate parts:

| Part                                             | Where    | How it updates                              |
| ------------------------------------------------ | -------- | ------------------------------------------- |
| **Website** (static files in `dist/`)    | Netlify  | Automatically when `main` changes         |
| **Database** (tables, policies, functions) | Supabase | By hand: run SQL in the Supabase SQL Editor |

There is no app server to deploy. Background: [ADR-0010](adr/0010-netlify-hosting.md) (Netlify) and [ADR-0002](adr/0002-supabase-backend-no-app-server.md) (Supabase).

**Live site:** https://conezone-main.netlify.app

## 1. Environment variables

| Name                                | Where to find it                                                                              | Used by                                                         |
| ----------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `PUBLIC_SUPABASE_URL`             | Supabase: the **Connect** button at the top of the project dashboard (Project URL)      | Build (local `.env`, Netlify, GitHub Actions)                 |
| `PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase: **Project Settings > API Keys**, the publishable key (`sb_publishable_...`) | Same                                                            |
| `E2E_EMAIL`, `E2E_PASSWORD`     | A real test account you create                                                                | Optional. GitHub Actions secret for `e2e/live-login.spec.ts`. |

- Both `PUBLIC_` values are **built into the JavaScript** by `astro build`. They are public by design, and they must be set **before** the build runs. Changing them means rebuilding.
- `src/lib/supabase.ts` stops the build with a clear error if either is missing.
- **Never** put the Supabase secret key or service role key anywhere in this project.

## 2. Set up the database (Supabase)

Do this once per Supabase project (for example, one for development and one for the live demo).

1. Create a project at [supabase.com](https://supabase.com/dashboard). Pick a region near your users.
2. **Authentication > Sign In / Providers > Email:** turn off **Confirm email** and set the minimum password length to **8**.
3. **Authentication > URL Configuration:** set **Site URL** to the Netlify URL (`https://conezone-main.netlify.app`). Use `http://localhost:4321` on the development project.
4. **SQL Editor > New query:** paste all of [`supabase/schema.sql`](../supabase/schema.sql) and run it. It creates the tables, Row Level Security policies, functions, and triggers.
5. **Authentication > Users > Add user** for each test account in the README (password `Password123!`, **Auto Confirm User** on).
6. **SQL Editor:** run [`supabase/seed.sql`](../supabase/seed.sql) to set their names and roles.
7. Check: **Table Editor > profiles** shows six rows with the right roles, and the RLS badge is on for `profiles`, `jobs`, and `assignments`.

> Seed users and the shared password are for development and the class demo only. Don't use them on a project with real people's data.

## 3. Set up the website (Netlify)

### First time

1. In Netlify, choose **Add new project > Import an existing project**, connect **GitHub**, and pick the ConeZone repository.
2. Build settings (Netlify usually detects Astro and fills these in):| Setting           | Value             |
   | ----------------- | ----------------- |
   | Branch to deploy  | `main`          |
   | Build command     | `npm run build` |
   | Publish directory | `dist`          |
3. Under **Environment variables**, add `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_PUBLISHABLE_KEY` from your live Supabase project. Also add `NODE_VERSION` = `24` so Netlify builds with the same Node version as CI.
4. Click **Deploy**. When it finishes, open the site URL and run the [smoke test](#5-check-a-deploy-smoke-test).
5. Optional: **Project configuration > General > Project details > Change project name** to get a nicer URL, then update the Supabase **Site URL** (step 2.3) and the link at the top of this file and the README.

### Switching branches or sites

The live site `conezone-main` deploys from `main`. To check or change that: **Project configuration > Build & deploy > Continuous deployment > Branches and deploy contexts > Configure**, confirm **Production branch** is `main`, and turn on **Deploy Previews** for pull requests. The older `conezone-bakeoff2` site still shows the Bakeoff 2 prototype; it can be left as is or deleted.

### Optional: keep the settings in the repo

Adding a `netlify.toml` at the repo root makes the build settings part of the code, so they're reviewed in pull requests and can't drift:

```toml
[build]
  command = "npm run build"
  publish = "dist"

[build.environment]
  NODE_VERSION = "24"
```

Settings in this file override the ones in the Netlify dashboard. Keep the Supabase values in the dashboard, not in this file.

## 4. Continuous integration and delivery

The full pipeline is pictured in [architecture.md](architecture.md#6-build-test-and-deploy-pipeline). In short: every pull request runs CI and gets a Netlify Deploy Preview, and every merge to `main` runs CI again and publishes to production.

- **CI** is `.github/workflows/ci.yml`. It runs on every pull request, every push to `main`, and by hand (**Actions > CI > Run workflow**). Details in [ADR-0008](adr/0008-testing-and-ci.md).
- CI builds with a placeholder Supabase URL unless you set repository **variables** `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_PUBLISHABLE_KEY` (**Settings > Secrets and variables > Actions > Variables**). The mocked E2E tests don't need them.
- To run the live login test in CI, add **secrets** `E2E_EMAIL` and `E2E_PASSWORD` for a real test account on the same page.
- **Protect `main`** so nothing deploys without passing CI: **Settings > Rules > Rulesets > New branch ruleset**, target `main`, and turn on **Require a pull request before merging** (1 approval) and **Require status checks to pass** with both CI jobs: *Type check, lint, unit tests, build* and *End-to-end tests (Playwright)*. Netlify builds separately from GitHub Actions, so this rule is what stops a failing commit from reaching production.

## 5. Check a deploy (smoke test)

After each production deploy, in a private browser window:

1. Open the site root. You are sent to **Log in**.
2. Visit `/does-not-exist`. The **Not found** page shows.
3. Log in as **dispatcher@conezone.test**. You land on **Jobs**.
4. Create a job needing 1 worker. It shows **Open, 0 / 1**.
5. Open it, assign **Jo Tran**. It shows **Staffed, 1 / 1**.
6. Log out, log in as **worker@conezone.test**. **My Jobs** shows that job only.
7. As the worker, visit `/jobs`. You see **Access denied**.

If any step fails, check the browser console and network tab first. A request to `undefined/rest/v1/...` means the environment variables were missing at build time.

## 6. Changing the database

`schema.sql` builds a **fresh** database. Running all of it again on an existing project fails, because the tables and policies already exist.

For a change to an existing project:

1. Write the change in the same pull request as the code that needs it, and add it to `schema.sql` in the right section so fresh installs stay correct. Then regenerate `src/lib/database.types.ts` (see "Database types" in the README) so TypeScript knows about the change.
2. Test it on the **development** Supabase project first by running only the new or changed SQL in the SQL Editor. Prefer statements that can run safely once, such as `create or replace function`, `alter table ... add column if not exists`, and `drop policy if exists` followed by `create policy`.
3. Before merging, run the same SQL on the **live** project. Database changes should go out **before** the code that depends on them, since old code usually still works with a new column but new code fails without it.
4. Merge. Netlify deploys the code.

Moving to Supabase CLI migrations (`supabase/migrations/`) would make this automatic and repeatable. It's a good next step if the schema keeps changing.

## 7. Rolling back

- **Website:** in Netlify, open **Deploys**, pick the last good deploy, and click **Publish deploy**. This takes seconds. Then revert the bad commit on `main` so the next deploy doesn't bring it back.
- **Database:** there is no automatic undo. Write and run SQL that reverses the change (for example, recreate the previous version of a function from `schema.sql` in git history). Before a risky change, save a copy of the data (Supabase **Database > Backups**, or `supabase db dump` with the CLI).

## 8. Local production preview

To see exactly what Netlify will serve:

```powershell
npm run build
npm run preview   # http://localhost:4321
```

This is the same build the Playwright tests use.
