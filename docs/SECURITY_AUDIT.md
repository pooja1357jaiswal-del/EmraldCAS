# EMRALD CAS Security Audit

## Scope

This audit covers authentication, authorization, MongoDB access, protected routes, API authorization, secrets, webhooks, security headers, and remaining Supabase dependencies. It does not claim a security certification.

## MongoDB direction

MongoDB is the selected application database. Supabase is not to be used as a database or authentication provider for this implementation.

## Findings

| Severity | File or module | Exact problem | Impact | Fix / verification status |
| --- | --- | --- | --- | --- |
| CRITICAL | `src/app/(auth)/auth-actions.ts` | Login, signup, password reset and logout were disabled or no-op. | Users could not establish or terminate a real authenticated session. | Fixed: MongoDB-backed signup/login, scrypt password hashes, signed HTTP-only session cookies, MongoDB session revocation and logout. |
| CRITICAL | `proxy.ts` | The proxy did not protect protected routes. | Unauthenticated users could navigate directly to dashboard routes. | Fixed: signed-session validation redirects unauthenticated protected-route requests to `/login`. |
| CRITICAL | `src/lib/auth/authorization.ts` | Authorization depended on Supabase session and membership clients. | Session validation could not match a MongoDB-only deployment and protected operations lacked a verified MongoDB membership boundary. | Fixed: MongoDB session, user and `organization_members` lookup for authenticated membership and role checks. |
| HIGH | `src/lib/supabase/*`, 85 source files | Supabase clients, service-role operations and webhook persistence remain in application modules. | A mixed database architecture creates inconsistent authorization, tenant boundaries and deployment failures. | Open: all feature modules must be migrated to MongoDB-backed repositories and Supabase dependencies removed. |
| HIGH | 46 API route modules | Several protected API handlers authorize a caller but still delegate persistence to Supabase. | MongoDB-only production deployments will fail or return mixed/unavailable behavior. | Open: migrate each protected route to MongoDB; keep server-side authorization before every tenant-scoped operation. |
| HIGH | `src/app/api/outreach/webhooks/[channel]/route.ts` and related webhook routes | Webhook persistence still requires Supabase service-role credentials. | MongoDB deployments cannot process verified provider events and legacy secret configuration remains required. | Open: replace service-role persistence with MongoDB and a tenant-safe event collection. |
| MEDIUM | `src/app/(auth)/auth-actions.ts` | Password reset is not implemented. | Account recovery is unavailable. | Honest unavailable state. Implement only through a verified email provider and single-use reset tokens. |
| MEDIUM | `src/lib/auth/session.ts` | Session records and login-attempt cleanup do not yet have automatic TTL maintenance. | Revoked or expired records may accumulate. | Recommended: add MongoDB TTL indexes for `expiresAt` and login-attempt timestamps. |
| MEDIUM | `proxy.ts`, API routes | Stateless cookie verification is not a substitute for server-side session revocation on every API operation. | Revoked users might retain the signed cookie until MongoDB session lookup is performed. | Server-side session lookup is used by authorization; API routes must continue using `requireOrganizationMembership` or role checks. |
| MEDIUM | `src/app/api/**/*.route` | No central application rate limiter is implemented across API routes. | Login attempts, AI calls and public endpoints can be abused. | Recommended: add MongoDB-backed or infrastructure rate limiting before production. |
| LOW | `next.config.ts` | Security headers were absent. | Reduced browser-side hardening against framing, MIME sniffing and cross-origin access. | Fixed: added `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` and `Cross-Origin-Opener-Policy`. |

## Verified fixes

- MongoDB user records use scrypt password hashes; plaintext passwords are never stored.
- Login uses a generic invalid-credential response and a 15-minute in-memory database attempt threshold.
- Session cookies are HTTP-only, `sameSite=lax`, secure in production, and signed with `AUTH_SESSION_SECRET`.
- Session validation checks both signature expiry and the MongoDB `auth_sessions` record.
- Logout deletes the server-side session and clears the cookie.
- Protected pages are redirected before rendering.
- Organization membership and role checks query MongoDB rather than trusting browser organization or profile IDs.
- `/api/health` now reports MongoDB health without exposing connection details.

## Remaining MongoDB migration risk

The authentication boundary is MongoDB-backed, but many feature modules still contain Supabase imports and persistence calls. These modules must not be considered production-ready until migrated to verified MongoDB repositories. No unresolved critical authentication issue from the baseline remains; mixed-database and feature migration issues remain HIGH until completed.

## Secret handling

`AUTH_SESSION_SECRET` and `MONGODB_URI` must remain server-only. `AUTH_SESSION_SECRET` is now listed in `.env.example` as an empty placeholder. No secret value is recorded in this report.
