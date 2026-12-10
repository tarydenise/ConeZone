
# ADR-0009: Use strict TypeScript

- **Status:** Accepted
- **Date:** December 2026
- **Deciders:** ConeZone team

## Context

The Bakeoff 2 prototype was written in JavaScript to move fast. The final project requires **strict TypeScript with no `any`**, using generics and utility types where they help. More teammates are now working in the same code, so shared shapes (roles, statuses, job rows, form values) need to be checked by the compiler, not by memory.

## Decision

We will write ConeZone in strict TypeScript:

- Write all code in TypeScript: `.ts` files in `src/lib/` and `lang="ts"` on the script tag in Svelte components.
- Extend Astro's strict preset in `tsconfig.json` (`"extends": "astro/tsconfigs/strict"`).
- **No `any`.** Use `unknown` and narrow it, or write a real type.
- Define shared types once and reuse them, for example `Role`, `JobStatus`, `JobRow`, `JobFormValues`, and `Profile`. Derive related types with utility types instead of copying them: `Role` is `keyof typeof ROLE_LABELS`, `ManualNextStatus` is `Exclude<JobStatus, 'open' | 'staffed'>`, and validation errors are `Partial<Record<keyof JobFormValues, string>>`.
- Type database rows from `src/lib/database.types.ts`, which the Supabase CLI generates from the schema. The database stores role and status as `text`, so the generated types say `string`; `src/lib/db.ts` narrows them with a small generic utility type, `Override<T, U>` (built from `Omit`), giving `ProfileRow`, `JobRecord`, and `Person` (a `Pick` of `ProfileRow`).
- `npm run typecheck` (`astro sync && tsc --noEmit`) runs in CI and blocks the pull request on any error ([ADR-0008](0008-testing-and-ci.md)).

## Alternatives considered

| Option                                                 | Why not                                                                                 |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| **Stay in JavaScript with JSDoc types**          | Doesn't meet the course requirement, and JSDoc checking is easy to skip.                |
| **TypeScript with the base (non-strict) preset** | Allows implicit `any` and loose null checks, which hide the bugs we most want caught. |

## Consequences

**Good**

- Mistakes like a misspelled status or a nullable field used without a check fail at build time.
- Editors autocomplete Supabase rows and component props.

**Bad**

- `src/lib/database.types.ts` must be regenerated after every schema change, or TypeScript will check against an old schema.
- Converting the prototype took a cleanup pass (pull request #3, `chore/ts-strict-cleanup`), which switched `tsconfig.json` to the strict preset and moved the Svelte components to `lang="ts"`.

**Neutral**

- Svelte components and `.ts` files share the same types, so the switch didn't change how the app runs, only what the compiler checks.
