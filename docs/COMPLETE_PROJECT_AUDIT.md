# EMRALD CAS baseline project audit

## Scope and evidence

Phase A records the local project structure, selected product modules, configuration and baseline type/lint checks. This is a preliminary architecture and product assessment. A full source-by-source review, interactive UI verification, database connectivity, integration execution and cybersecurity assessment remain unverified. No security certification or production readiness is asserted.

## Architecture observed

- Project directory is `emrald-cas` beneath the workspace. Next.js App Router, React, strict TypeScript, Tailwind CSS 4 and shared UI primitives are present.
- Source inventory at inspection contained 243 TypeScript/TSX files, 34 page files and 46 API route handlers. There are 13 test files.
- `src/features` contains feature UI, `src/components` shared UI, `src/lib` domain and integration modules, and `src/app` pages and route handlers. Server actions are grouped under `src/app/(dashboard)`.
- MongoDB driver and a shared connection implementation exist under `src/lib/mongodb`. The application also retains Supabase dependencies and references throughout the source.
- The root Git repository is on `master` with no commits and the project directory untracked. No Git remote was listed. The project has no separate `.git` directory. No checkpoint or commit was created.
- `README.md` is still the Next.js starter guide. Existing documentation covers many product modules but includes historical architecture descriptions.

## Findings

Severity here describes product or delivery impact. Security impact was not assessed for any finding.

| Severity | File or module | Problem and business impact | Recommendation | Status and evidence |
| --- | --- | --- | --- | --- |
| CRITICAL | `src/app/(auth)/auth-actions.ts`, `proxy.ts` | Authentication actions return an unavailable state and logout is a no-op. The proxy performs no authentication or authorization check, so protected routes are not independently gated. | Implement server-validated sessions, route protection and server-side authorization before enabling protected product workflows. | Open. Verified in source; all login, signup, password reset and onboarding actions return the disabled response. |
| CRITICAL | `src/lib/auth/authorization.ts`, `src/lib/supabase/*`, MongoDB modules | The authorization implementation remains Supabase-authenticated while the intended database and project direction are MongoDB. Server operations can therefore have incompatible session and data boundaries. | Replace the Supabase authorization boundary with MongoDB-backed sessions or an explicitly approved authentication provider, then enforce tenant and profile checks per operation. | Open. Verified by package dependencies and direct source imports. |
| HIGH | `src/lib/supabase`, `src/app/analytics/page.tsx`, `src/app/business-units/page.tsx`, `package.json` | The application still imports Supabase clients despite MongoDB being the selected database. Analytics and business units depend on the older data interface, creating a deployment and maintenance mismatch. | Plan an incremental MongoDB migration by feature and verify behavior with isolated test data before removing legacy dependencies. | Open. 77 source files contained `@/lib/supabase/` references. This count measures direct alias references only. |
| HIGH | `src/app/page.tsx`, `src/features/dashboard/dashboard-overview.tsx` | The static home page passes empty arrays and no email into a dashboard describing itself as live. The displayed counts do not represent loaded workspace data. | Connect the overview to the intended workspace data or explicitly present an unconfigured state. | Open. The page passes empty memberships, members, business units and activities. |
| MEDIUM | `src/features/dashboard/dashboard-overview.tsx` | The business-unit quick action names specific companies, conflicting with the universal product positioning. | Use configurable, generic copy. | Open. The quick-action description names Emerald Tech, SolarConnect and AutoClinic. |
| MEDIUM | `docs/DATABASE_ARCHITECTURE.md`, `docs/FRONTEND_ARCHITECTURE.md`, `README.md` | Documentation describes a Supabase/PostgreSQL architecture and outdated frontend capabilities, or only the starter app. New maintainers can follow obsolete setup instructions. | Reconcile documentation with the implemented architecture and migration state. | Open. Compared the documents with package and source structure. |
| HIGH | Workspace Git metadata | No commit or remote is available in the local repository, so there is no recorded baseline or configured push target. | Review intended tracked files and establish an authorized baseline before deployment work. | Open. `git status --short --branch`, `git log -1` and `git remote` showed an unborn branch, untracked project and no remote. |
| INFORMATIONAL | `src/lib/mongodb/connection.ts`, `src/lib/mongodb/config.ts` | A reusable driver connection and environment-based database name are present. Runtime connectivity is unverified. | Validate in an authorized environment during database integration work. | Observed by source inspection only. No ping performed. |

## Baseline checks

| Check | Result |
| --- | --- |
| `npm.cmd run typecheck -- --incremental false` | Passed, exit 0 |
| `npm.cmd run lint` | Passed, exit 0 |
| `npm.cmd test` | Failed, exit 1: 37 passed and 12 failed |
| `npm.cmd run build` | Passed, exit 0 |
| Database ping and external integrations | Not performed |
| Browser and responsive checks | Not performed |

The commands used the Windows npm executable because the PowerShell npm wrapper could not run in this environment. No application code was changed.

### Test failure baseline

- The automated suite reported 37 passing tests and 12 failing tests.
- Eleven or more failures are missing Supabase migration files under `supabase/migrations`; this reflects stale migration-based tests rather than executable application assertions passing against a live database.
- The suite also contains application-level Supabase membership and schema assumptions that conflict with the MongoDB-only target architecture.
- These failures are a baseline blocker for production QA and must be resolved by replacing stale migration expectations and tests with MongoDB-backed, live isolated integration tests.

## Remaining work

Complete the product-level review of individual workflows and verify data behavior in an isolated environment. Security review and hardening require a separately authorized qualified reviewer. Production deployment, repository publication and live verification have not been performed. No secrets or environment values are included in this report.
