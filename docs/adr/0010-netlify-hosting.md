
# ADR-0010: Host on Netlify with deploys from GitHub

- **Status:** Accepted
- **Date:** November 2026
- **Deciders:** ConeZone team

## Context

The build output is a folder of static files (`dist/`) ([ADR-0001](0001-static-astro-with-svelte-islands.md)). We need a public live demo URL, HTTPS, and automatic deploys so the course's CI/CD requirement is met without manual uploads.

## Decision

We will host the site on **Netlify**, connected to the GitHub repository:

- **Production** deploys automatically when `main` changes.
- **Deploy Previews** build every pull request at its own URL, so reviewers can try a change before it merges.
- Build command `npm run build`, publish directory `dist`.
- `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_PUBLISHABLE_KEY` are set as Netlify environment variables (they are built into the JavaScript, so they must exist before the build).

Setup steps are in [deployment.md](../deployment.md).

## Alternatives considered

| Option                     | Why not                                                                                                                                         |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **GitHub Pages**     | Free and simple, but no deploy previews for pull requests, and environment variables would have to be passed through a custom Actions workflow. |
| **Vercel**           | Equally good for static sites. Netlify was already in use for the Bakeoff 2 demo.                                                               |
| **Cloudflare Pages** | Also a good fit. No strong reason to move.                                                                                                      |

## Consequences

**Good**

- Push to `main` and the live site updates in about a minute.
- Astro's `404.html` is served automatically for unknown paths.
- No rewrite rules are needed, because job pages use query strings ([ADR-0005](0005-query-string-job-routes.md)).

**Bad**

- Netlify builds independently of GitHub Actions, so a commit can deploy even if CI fails. Branch protection on `main` (CI must pass before merging) prevents this.
- The database is deployed separately (SQL in Supabase), so a schema change and the code that needs it must be released together by hand.

**Neutral**

- Any static host would work, since the site is plain files with no host-specific features. Moving later is low risk.
