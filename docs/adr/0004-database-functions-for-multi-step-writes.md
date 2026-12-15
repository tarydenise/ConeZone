
# ADR-0004: Put multi-step writes and status changes in database functions

- **Status:** Accepted
- **Date:** November 2026
- **Deciders:** ConeZone team

## Context

Some actions are more than one write and must happen together:

- **Assigning workers** inserts assignment rows and may flip the job from Open to Staffed.
- **Removing a worker** deletes a row and may flip the job from Staffed back to Open.
- **Changing status** must follow allowed paths (for example, only In Progress can become Completed).

If the browser did these as separate calls, a dropped connection could leave a job "Open" with a full crew. Two dispatchers assigning at the same moment could also overfill a job. We have no server to wrap the steps in a transaction ([ADR-0002](0002-supabase-backend-no-app-server.md)).

## Decision

We will write these actions as **PL/pgSQL functions** that the browser calls with `supabase.rpc(...)`:

| Function                                 | What it does                                                                                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `set_job_status(p_job_id, p_status)`   | The only way to set In Progress, Completed, or Cancelled. Office roles on any job; a Supervisor on their own job (start or complete only). |
| `assign_workers(p_job_id, p_user_ids)` | Adds people to a crew and updates Open/Staffed                                                                                             |
| `remove_assignment(p_assignment_id)`   | Removes one person and updates Open/Staffed                                                                                                |

Each function:

1. Is `security definer` with `search_path = ''`, and checks the caller's role first: `is_office()` for crew changes; for `set_job_status`, also a Supervisor on that job's crew (start or complete only).
2. **Locks the job row** (`select ... for update`) so concurrent calls run one after another.
3. Validates input and state, raising `PT4xx` errors ([ADR-0006](0006-pt-error-codes.md)).
4. Does all of its writes in one transaction (a Postgres function call is always atomic).
5. Calls the internal `sync_job_status(job_id)` to keep Open and Staffed in step with the crew size.

`sync_job_status` has `execute` revoked from every client role, so it can only run inside other functions.

Two **triggers** back this up for direct edits: `protect_final_jobs` blocks changes to final jobs and bad status moves, and `check_workers_needed` keeps status right when "workers needed" is edited (and refuses to go below the current crew size).

Full reference: [API documentation](../api.md#database-functions-rpc).

## Alternatives considered

| Option                                                                        | Why not                                                                                                                                               |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Several calls from the browser**                                      | Not atomic, and open to race conditions between dispatchers.                                                                                          |
| **Insert/delete policies on `assignments` plus a trigger for status** | Possible, but the "fully staffed", "only active workers", and "already on the job" checks with clear error messages are much simpler in one function. |
| **Supabase Edge Functions**                                             | Brings back server code, deploys, and cold starts for logic that fits naturally in SQL.                                                               |

## Consequences

**Good**

- Each action is all-or-nothing and safe under concurrent use.
- Business rules and their error messages live next to the data.
- The UI just calls the function and shows the error message.

**Bad**

- Logic is in PL/pgSQL, which is less familiar to the team and is not covered by Vitest.
- `security definer` functions bypass RLS, so each one **must** check the role itself. Forgetting this would be a security hole. Code review checks for it.
- Changing a function means rerunning SQL in Supabase ([deployment](../deployment.md)).

**Neutral**

- Plain single-row edits (job details, deletes) still go straight to the table under RLS; only multi-step actions use functions.
