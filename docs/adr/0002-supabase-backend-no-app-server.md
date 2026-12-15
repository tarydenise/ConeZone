
# ADR-0002: Use Supabase for auth and data, with no app server of our own

- **Status:** Accepted
- **Date:** November 2026
- **Deciders:** ConeZone team

## Context

ConeZone needs email and password accounts, a relational database (jobs, people, and the many-to-many crew assignments between them), and role-based rules. A static site ([ADR-0001](0001-static-astro-with-svelte-islands.md)) has no backend, so something has to provide authentication and an API.

## Decision

We will use **Supabase** as the whole backend:

- **Supabase Auth** for sign up, log in, log out, and sessions (email and password).
- **Supabase Postgres** for data. The schema lives in the repo as [`supabase/schema.sql`](../../supabase/schema.sql).
- **PostgREST** (Supabase's built-in REST API) for reads and writes, called from the browser with `@supabase/supabase-js`.

The browser holds only the public **publishable key**. The service role key is never used by the app and is never committed.

## Alternatives considered

| Option                                                                   | Why not                                                                                                                                        |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Our own Node/Express API plus a database**                       | Full control, but we would have to build and secure auth, sessions, and every endpoint, and host a server. Too much for the time we have.      |
| **Firebase (Auth plus Firestore)**                                 | Firestore is a document store. Crew assignments, staffing counts, and cascading deletes fit relational tables and SQL constraints much better. |
| **Astro or Netlify serverless functions in front of the database** | Adds a server layer back in, along with cold starts and another place for rules to live.                                                       |

## Consequences

**Good**

- Auth, a REST API, and a managed Postgres database with no server code.
- The schema, constraints, and rules are plain SQL in one file that we can read, review, and rerun.
- A free tier covers development and the demo.

**Bad**

- The browser talks straight to the database API, so **anyone can call it with the public key.** This is only safe because every table has Row Level Security ([ADR-0003](0003-database-is-the-security-boundary.md)).
- Logic that needs several steps must be written in SQL (PL/pgSQL) instead of JavaScript ([ADR-0004](0004-database-functions-for-multi-step-writes.md)).
- We depend on one vendor for auth, the API, and the database.
- Schema changes are applied by hand in the SQL editor (see [deployment](../deployment.md)). There are no migration files yet.

**Neutral**

- The data is standard Postgres, so it could be moved to another host, but Auth and the API shape are Supabase-specific.
