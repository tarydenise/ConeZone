
# ADR-0003: Make the database the security boundary (Row Level Security)

- **Status:** Accepted
- **Date:** November 2026
- **Deciders:** ConeZone team

## Context

ConeZone has four roles (Admin, Dispatcher, Supervisor, Field Worker) with different rights (see the permissions table in the [README](../../README.md)). Role-based access control is our first advanced feature.

All of our code runs in the browser ([ADR-0001](0001-static-astro-with-svelte-islands.md), [ADR-0002](0002-supabase-backend-no-app-server.md)). Anyone can open the developer tools, read the public key, and call the Supabase API directly. Any rule checked only in page code can be skipped.

## Decision

We will make **the database enforce every permission.** The interface will only hide what a role can't use.

1. **Row Level Security (RLS) is on for every table**, and every policy is written `to authenticated`. Logged-out visitors (`anon`) match no policy, so they read and write nothing.
2. **Default deny.** A table has only the policies it needs. `assignments` has no insert, update, or delete policy at all, so crew changes are only possible through database functions ([ADR-0004](0004-database-functions-for-multi-step-writes.md)).
3. **Shared helper functions** keep every policy consistent:
   - `my_role()` returns the user's role, or `null` if they are logged out or **deactivated**. A deactivated user is treated as logged out everywhere.
   - `is_office()` is true for Dispatchers and Admins.
   - `is_job_member(job_id)` and `shares_job_with(user_id)` answer crew questions.
     These are `security definer` with `search_path = ''` so they can look past RLS without recursion and can't be hijacked by a malicious schema.
4. **Column privileges protect columns RLS can't.** RLS controls rows, not columns. So `UPDATE` and `INSERT` are revoked on `jobs` and granted back only for the editable columns. `status` and `created_by` can't be written directly.
5. **Triggers enforce data rules** that apply to everyone, such as "completed and cancelled jobs can't change" and the allowed status transitions.
6. **In the browser**, `src/lib/permissions.ts` maps roles to actions (`can(role, action)`), `src/lib/pageAccess.ts` lists which roles may open each page (with a test that every page has a rule), `nav.ts` builds menus from the same permissions, and `auth.ts` redirects or shows Access denied. This is for a clean UI only.

## Alternatives considered

| Option                                                         | Why not                                                                                                                                                             |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Check roles only in the UI**                           | Trivially bypassed with the public key and a direct API call.                                                                                                       |
| **Put an API server in front of the database**           | Would let us check roles in JavaScript, but brings back the server we chose not to run ([ADR-0002](0002-supabase-backend-no-app-server.md)).                         |
| **Store the role in the auth token (JWT custom claims)** | Faster policies, but a role change or deactivation would not take effect until the token refreshes. Reading `profiles` each time means deactivation is immediate. |

## Consequences

**Good**

- One place to audit security: `supabase/schema.sql`.
- Rules hold no matter what client calls the API. F2's acceptance test (a Field Worker calling Supabase directly to create a job) fails as it should.
- A job you aren't allowed to see returns no row, so it looks the same as a job that doesn't exist. This leaks nothing.

**Bad**

- Policies are SQL, which is harder to unit test than JavaScript. We test them by hand with each seeded role.
- Permissions are described twice (SQL policies and functions, and `permissions.ts`). They must be kept in step. The README's "Adding a new action or page" steps list both places.
- Every policy calls helper functions, which adds a small lookup cost per query. Fine at our scale.
- Roles are set in the Supabase dashboard or by SQL until the Admin screen (F3) is built.

**Neutral**

- Role checks still exist in the UI, but only to hide controls and redirect. Removing them would not open any hole.
