
# ADR-0006: Report rule violations with `PT4xx` error codes

- **Status:** Accepted
- **Date:** November 2026
- **Deciders:** ConeZone team

## Context

Our feature plans define standard responses: 400 bad input, 403 role not allowed, 404 not found, 409 conflict with the current state. Our rules live in database functions and triggers ([ADR-0004](0004-database-functions-for-multi-step-writes.md)), and a plain `raise exception` comes back from Supabase as a generic error that the UI can't tell apart.

## Decision

We will raise rule errors with **PostgREST's custom status codes**: `errcode = 'PT400'`, `'PT403'`, `'PT404'`, or `'PT409'`. PostgREST turns `PTxyz` into HTTP status `xyz`, and `supabase-js` puts the code in `error.code` and our message in `error.message`.

The messages are written for people (for example "Only 1 spot(s) left. Pick fewer people or increase workers needed"), so the UI can show them as they are. Helpers such as `friendlyJobError` in `src/lib/jobValidation.ts` map the remaining Postgres codes (`23514` check failed, `42501` permission denied) to friendly text.

The full table is in the [API documentation](../api.md#error-codes).

## Alternatives considered

| Option                                                                                     | Why not                                                                                                                                   |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Generic exceptions, sorted out by message text**                                   | Fragile: changing a message would break the UI.                                                                                           |
| **Return a status value (for example `{ ok: false, reason }`) instead of raising** | The transaction would still commit any earlier writes, and every caller must remember to check the result. Raising rolls everything back. |
| **Standard SQLSTATE codes only**                                                     | They don't match our 400/403/404/409 plan and become HTTP 400 or 500.                                                                     |

## Consequences

**Good**

- The HTTP status matches our plans, so the network tab and tests are easy to read.
- The UI branches on a stable code and shows the database's message.

**Bad**

- `PTxyz` codes are PostgREST-specific. If we ever left Supabase, they would need mapping.
- Messages shown to users live in SQL, so wording changes need a database update.

**Neutral**

- Standard Postgres errors (`23514`, `42501`, `23505`) still come back as they are; only our own rules use `PT` codes.
