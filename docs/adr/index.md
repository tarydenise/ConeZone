# Architecture Decision Records

An Architecture Decision Record (ADR) is a short record of one important technical choice: the situation, what we decided, what else we considered, and the good, bad, and neutral results. They explain **why** ConeZone is built the way it is, so a new teammate (or a grader) can follow our reasoning without asking.An Architecture Decision Record (ADR) captures one important technical choice: the problem we faced, what we chose, what else we considered, and what the choice costs us. They explain **why** ConeZone is built the way it is, so a new teammate (or a grader) can follow our reasoning without asking.

## Index

| ADR                                                     | Decision                                                            | Status   |
| ------------------------------------------------------- | ------------------------------------------------------------------- | -------- |
| [0001](0001-static-astro-with-svelte-islands.md)         | Build a static Astro site with Svelte 5 islands                     | Accepted |
| [0002](0002-supabase-backend-no-app-server.md)           | Use Supabase for auth and data, with no app server of our own       | Accepted |
| [0003](0003-database-is-the-security-boundary.md)        | Make the database the security boundary (Row Level Security)        | Accepted |
| [0004](0004-database-functions-for-multi-step-writes.md) | Put multi-step writes and status changes in database functions      | Accepted |
| [0005](0005-query-string-job-routes.md)                  | Address job pages with a query string (`/jobs/view?id=5`)         | Accepted |
| [0006](0006-pt-error-codes.md)                           | Report rule violations with `PT4xx` error codes                   | Accepted |
| [0007](0007-local-job-times-single-time-zone.md)         | Store job times as local date and time in one company time zone     | Accepted |
| [0008](0008-testing-and-ci.md)                           | Test with Vitest and Playwright (mocked Supabase) in GitHub Actions | Accepted |
| [0009](0009-strict-typescript.md)                        | Use strict TypeScript                                               | Accepted |
| [0010](0010-netlify-hosting.md)                          | Host on Netlify with deploys from GitHub                            | Accepted |

## How we write ADRs

- One decision per file, numbered in order: `NNNN-short-title.md`.
- Add an ADR when a choice is hard to reverse, affects more than one feature, or was argued about in review.

- ADRs are an append-only log. Never delete one, and never rewrite an accepted ADR to change the decision. Write a new ADR and mark the old one **Superseded by ADR-NNNN** (or **Deprecated** if the decision simply no longer applies).
- Keep each ADR to one or two pages.

### Template

```markdown
# ADR-NNNN: Title in plain words

- **Status:** Proposed | Accepted | Deprecated | Superseded by ADR-NNNN
- **Date:** YYYY-MM-DD
- **Deciders:** names

## Context
The situation and the forces behind the decision: the problem, the constraints, what matters.

## Decision
We will ...

## Alternatives considered
Each option, and why we did not pick it.

## Consequences
**Good:** what gets easier.

**Bad:** what gets harder, and what we must now watch for.

**Neutral:** what changes without being better or worse.
```
