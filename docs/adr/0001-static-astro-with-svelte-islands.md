
# ADR-0001: Build a static Astro site with Svelte 5 islands

- **Status:** Accepted
- **Date:** November 2026 (after Bakeoff 2)
- **Deciders:** ConeZone team

## Context

The course asked us to prototype the same core features (F1, F2, F4, F6, F7) in two stacks and pick one. Bakeoff 1 used SvelteKit with server rendering. Bakeoff 2 ([plan](../BAKEOFF_2_PLAN.md)) used Astro with static output.

What matters for ConeZone:

- **Field workers use phones on job sites**, often on weak mobile data. Pages must load fast with little JavaScript.
- **The grade requires Lighthouse scores above 90** and WCAG 2.1 AA.
- **Most screens are personal** (My Jobs, job detail), so their data can't be baked into HTML at build time anyway.
- **We are a small student team** with limited time to learn and operate infrastructure.

## Decision

We will build ConeZone as a **static Astro site** (`output: 'static'`, the default). Astro renders every page to plain HTML at build time. Interactive parts (forms, job list, crew panel) are **Svelte 5 components** loaded as islands through `@astrojs/svelte`, written with runes (`$state`, `$derived`, `$props`).

Each island checks the login session in the browser and loads that user's data from Supabase (see [ADR-0002](0002-supabase-backend-no-app-server.md)).

## Alternatives considered

| Option                                                  | Why not                                                                                                                                                                                                                       |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **SvelteKit with server rendering** (Bakeoff 1)   | Pages could know the user before they render, so no "Loading..." flash. But it needs a running server (or serverless functions), server-side session cookies (`@supabase/ssr`), and more moving parts to deploy and secure. |
| **Astro with server output and an adapter**       | Mixes both models: we would carry server complexity while still writing most UI as islands.                                                                                                                                   |
| **A single-page app (React or Svelte with Vite)** | Ships one large JavaScript bundle up front, which works against the Lighthouse target on phones, and needs extra work for the 404 page and routing on a static host.                                                          |

## Consequences

**Good**

- Very little JavaScript per page. Only islands hydrate, so Lighthouse performance is high.
- Hosting is just files on a CDN ([ADR-0010](0010-netlify-hosting.md)). No server to patch, scale, or pay for.
- Svelte islands are small, reusable components (`Loading`, `Empty`, `ErrorMessage`, `ConfirmDialog`, `JobForm`).

**Bad**

- **Pages don't know who is logged in.** Every protected page shows "Loading..." briefly while the island checks the session. This is listed in the README's known issues.
- **No server code** means all security must live in the database ([ADR-0003](0003-database-is-the-security-boundary.md)) and multi-step logic must be database functions ([ADR-0004](0004-database-functions-for-multi-step-writes.md)).
- **Pages can't be generated per job,** so job pages use a query string ([ADR-0005](0005-query-string-job-routes.md)).
- Functions can't be passed from an `.astro` file into an island, so small wrapper islands (for example `NewJob.svelte`) pass callbacks to shared components.

**Neutral**

- The team learns Astro's island model instead of SvelteKit's routing and load functions. Svelte component skills carry over either way.
