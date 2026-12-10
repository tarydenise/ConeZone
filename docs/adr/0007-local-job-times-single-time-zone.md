
# ADR-0007: Store job times as local date and time in one company time zone

- **Status:** Accepted
- **Date:** November 2026
- **Deciders:** ConeZone team

## Context

A traffic control job is described the way a dispatcher says it: "Tuesday, 7:00 PM to 5:00 AM." Many jobs run overnight. The company works in one area, so everyone shares one time zone.

Using a timestamp with a time zone for start and end would force us to pick a zone when saving and convert it when showing, and JavaScript's `new Date("YYYY-MM-DD")` reads dates as UTC, which shows the wrong day in the evening.

## Decision

We will store job times the way dispatchers say them, as a local date and time:

- Store `date` (`date`), `start_time` and `end_time` (`time without time zone`) on `jobs`.
- **An end time earlier than the start time means the job ends the next day.** Equal times are rejected by the `jobs_end_not_equal_start` constraint.
- All date math goes through one helper, `src/lib/time.ts`. It builds local `Date` objects from parts (never `new Date("YYYY-MM-DD")`), adds a day for overnight jobs, and takes `now` as a parameter so it can be unit tested.

## Alternatives considered

| Option                                  | Why not                                                                                                                                                                |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`timestamptz` start and end** | Correct across zones, but adds conversions everywhere for a company that works in one zone, and the form would still have to work out the end date for overnight jobs. |
| **Store an explicit end date**    | More fields for dispatchers to fill in and more ways to get it wrong. The overnight rule covers every real case (no job lasts over 24 hours).                          |

## Consequences

**Good**

- The form matches how dispatchers think, and overnight jobs need no extra input.
- One tested helper replaces date logic scattered across features.

**Bad**

- Times assume the browser is in the company's time zone. A worker whose phone is set to another zone would see "upcoming" calculated wrongly.
- Daylight saving changes during an overnight job are ignored (the job can look an hour longer or shorter).
- Both are listed in the README's known issues.

**Neutral**

- If the company ever works across time zones, this decision will need a new ADR (likely switching to `timestamptz`).
