# ADR-0008: Test with Vitest and Playwright (mocked Supabase) in GitHub Actions

- **Status:** Accepted
- **Date:** December 2026
- **Deciders:** ConeZone team

## Context

The course requires a fully automated CI/CD pipeline with unit tests and critical end-to-end flows that pass in CI. Our app talks to a hosted Supabase project. Running every pull request against the real project would need shared secrets, would leave test data behind, and would fail whenever the network or Supabase is slow.

## Decision

We will test at two levels and run both automatically on every pull request.

**Unit tests: Vitest.** Pure logic lives in `src/lib/` (validation, time, job status, permissions) and has tests next to it (`*.test.ts`).

**End-to-end tests: Playwright**, run against the **built** site (`astro build` then `astro preview`), the same files Netlify serves. Each test runs in a desktop and a phone-size browser.

- `e2e/support/mockSupabase.ts` intercepts the Supabase URLs that `supabase-js` calls (`/auth/v1/token`, `/auth/v1/logout`, `/rest/v1/{table}`) and answers with test data. This lets the critical login and role flows run in CI without a database or real accounts.
- `e2e/live-login.spec.ts` logs in to the real project and runs only when `E2E_EMAIL` and `E2E_PASSWORD` secrets are set. Otherwise it is skipped.

**CI: GitHub Actions** (`.github/workflows/ci.yml`) runs on every pull request and every push to `main`:

1. `checks`: `npm ci`, `npm run typecheck`, `npm run lint` (ESLint, including no explicit `any`), `npm test`, `npm run build`
2. `e2e`: installs Chromium, runs `npm run test:e2e`, and keeps the HTML report for 14 days

A failing job blocks the pull request (with branch protection on `main`). Deployment is handled by Netlify ([ADR-0010](0010-netlify-hosting.md)).

## Alternatives considered

| Option                                                      | Why not                                                                                                         |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **E2E against the real Supabase project on every PR** | Flaky, needs secrets in every run (including forks), and pollutes shared data. Kept as one optional live test.  |
| **A local Supabase stack in CI (Docker)**             | Most realistic, including RLS. Heavier to set up and slower. A good future step for testing policies.           |
| **Cypress**                                           | Also allowed. Playwright has built-in phone emulation, parallel runs, and request interception with less setup. |

## Consequences

**Good**

- Fast, reliable CI with no secrets needed.
- Testing the built site catches static-build problems that `astro dev` hides.

**Bad**

- **Mocked E2E tests don't test RLS policies or database functions.** If the real API changes shape, the mock can drift. The optional live test and manual role checks cover this gap for now.
- The mock must be updated when a feature adds new tables or RPC calls.

**Neutral**

- CI takes a few minutes per pull request, mostly installing the Playwright browser.
