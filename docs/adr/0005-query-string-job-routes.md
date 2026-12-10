
# ADR-0005: Address job pages with a query string

- **Status:** Accepted
- **Date:** November 2026
- **Deciders:** ConeZone team

## Context

Each job needs a detail page and an edit page. In a static build ([ADR-0001](0001-static-astro-with-svelte-islands.md)), Astro makes one HTML file per route at build time. Jobs are created at runtime, and each user can see different jobs, so we can't list every job id when we build.

## Decision

We will use **one static page per screen** and pass the job id in the query string:

- `/jobs/view?id=5` (detail and crew)
- `/jobs/edit?id=5` (edit form)

The island reads `id` from `location.search`, then loads the job with `.maybeSingle()`. A missing id, an unknown id, and a job the user may not see all show the same "Not found" state.

## Alternatives considered

| Option                                                                                            | Why not                                                                                                                              |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **Path routes (`/jobs/5`) with `getStaticPaths`**                                       | Needs every id at build time, and would need a rebuild for each new job.                                                             |
| **Path routes with a host rewrite** (for example a Netlify `/jobs/* /jobs/view 200` rule) | Works, but ties routing to one host's config and makes local `astro dev` and `astro preview` behave differently from production. |
| **Server rendering**                                                                        | Rejected in [ADR-0001](0001-static-astro-with-svelte-islands.md).                                                                     |

## Consequences

**Good**

- Works on any static host and in local preview with no rewrite rules.
- Links are still shareable and bookmarkable.

**Bad**

- URLs are less tidy than `/jobs/5`.
- The page can't show the job title in `<title>` until the island loads the job.
- Every job page must handle a missing or invalid `id` itself.

**Neutral**

- If we ever move to server rendering, these routes can switch to `/jobs/5` with a redirect from the old URLs.
