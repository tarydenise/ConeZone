
# ConeZone Documentation

Start with the project [README](../README.md) for setup. This folder explains how ConeZone is built and why.

| Document                                    | What it covers                                                                                                                                                                     |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [architecture.md](architecture.md)           | System diagram, code structure, data model, job status lifecycle, request flows, CI/CD pipeline, security summary                                                                  |
| [api.md](api.md)                             | Supabase Auth calls, tables and who can read or write them, database functions (`set_job_status`, `assign_workers`, `remove_assignment`), triggers, error codes, page routes |
| [deployment.md](deployment.md)               | Environment variables, Supabase setup, Netlify setup, CI/CD, smoke test, database changes, rollback                                                                                |
| [adr/index.md](adr/index.md)                 | Architecture Decision Records: the trade-offs behind each major technical choice                                                                                                   |
| [SPEC.md](SPEC.md)                           | Product specification: roles, features, wireframes, data models, user flows, edge cases                                                                                            |
| [feature-inventory.md](feature-inventory.md) | MVP feature list (F1 to F11) with dependencies                                                                                                                                     |
| [plans/](plans/README.md)                    | One implementation plan per feature, and the build order                                                                                                                           |
| [BAKEOFF_2_PLAN.md](BAKEOFF_2_PLAN.md)       | The Astro prototype plan, AI usage log, and lessons learned                                                                                                                        |
| [retros/](retros/TEMPLATE.md)                | Sprint planning and retrospective notes                                                                                                                                            |

## Architecture Decision Records

| ADR                                                         | Decision                                    |
| ----------------------------------------------------------- | ------------------------------------------- |
| [0001](adr/0001-static-astro-with-svelte-islands.md)         | Static Astro site with Svelte 5 islands     |
| [0002](adr/0002-supabase-backend-no-app-server.md)           | Supabase for auth and data, no app server   |
| [0003](adr/0003-database-is-the-security-boundary.md)        | The database is the security boundary (RLS) |
| [0004](adr/0004-database-functions-for-multi-step-writes.md) | Multi-step writes in database functions     |
| [0005](adr/0005-query-string-job-routes.md)                  | Query-string job routes                     |
| [0006](adr/0006-pt-error-codes.md)                           | `PT4xx` error codes                       |
| [0007](adr/0007-local-job-times-single-time-zone.md)         | Local job times, one time zone              |
| [0008](adr/0008-testing-and-ci.md)                           | Vitest, Playwright, and GitHub Actions      |
| [0009](adr/0009-strict-typescript.md)                        | Strict TypeScript                           |
| [0010](adr/0010-netlify-hosting.md)                          | Netlify hosting                             |
