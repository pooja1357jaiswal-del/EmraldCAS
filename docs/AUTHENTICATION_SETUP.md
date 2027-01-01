# EMRALD CAS Authentication Setup

## Implemented Architecture

EMRALD CAS uses Supabase Auth with Next.js SSR cookie sessions.

- Browser operations use `createSupabaseBrowserClient`.
- Server Components, Server Actions, and route handlers use `createSupabaseServerClient`.
- Session refresh is handled by `proxy.ts` and `src/lib/supabase/proxy.ts`.
- Protected root routes require a valid authenticated user.
- Dashboard access requires at least one active organization membership.
- Email/password registration and password recovery use Supabase Auth.

## Authentication Routes

- `/login`
- `/signup`
- `/verify-email`
- `/forgot-password`
- `/reset-password`
- `/auth/callback`
- `/onboarding`

The authentication callback exchanges Supabase verification or recovery codes through `exchangeCodeForSession`.

## Supabase Dashboard Configuration

Configure these values in **Authentication > URL Configuration**:

### Local Development

- Site URL: `http://localhost:3000`
- Redirect allowlist:
  - `http://localhost:3000/auth/callback`
  - `http://localhost:3000/auth/callback?next=/reset-password`

### Production

- Site URL: the deployed HTTPS application URL
- Redirect allowlist:
  - `https://YOUR_DOMAIN/auth/callback`
  - `https://YOUR_DOMAIN/auth/callback?next=/reset-password`

Supabase must allow only exact application-owned callback URLs. Redirect paths are validated before use.

## Email Settings

Enable email confirmation for signup unless deliberately testing a non-production exception.

Configure a working email sender for:

- Signup verification
- Password reset
- Expired-link recovery

Supabase's default development email provider may rate-limit or prevent reliable delivery.

## Organization Onboarding

The signup action stores a `pending_organization_name` value in Supabase Auth user metadata. It does not create an organization or assign a role.

After verified email callback, `/onboarding` submits only a validated organization name and optional phone number.

The server action calls the `create_organization` PostgreSQL security-definer function. The function:

- Requires `auth.uid()`
- Validates organization names and slugs
- Creates the organization
- Adds the current user as owner
- Returns an existing owner organization on retry to prevent duplicate onboarding

The browser cannot choose an organization ID or role.

## Profile Integration

The Step 7 `on_auth_user_created` trigger creates a profile from Auth user metadata. `/onboarding` updates the verified user's own profile name and optional phone.

No passwords are stored in `profiles`.

## Session and Route Protection

Next.js proxy refreshes Supabase cookies and calls `auth.getUser()`.

Server Components and Server Actions validate the current user again before protected operations. The root route redirects:

- Unauthenticated users to `/login`
- Authenticated users without organization membership to `/onboarding`

The existing application shell is only rendered after server-side session and membership checks.

## Authorization

`src/lib/auth/authorization.ts` provides:

- `getAuthenticatedUser`
- `getOrganizationMemberships`
- `requireOrganizationMembership`
- `requireOrganizationRole`

These utilities support organization and role checks, but RLS and server-side validation remain the security boundary.

## Local Testing

1. Start the application:

```bash
npm run dev
```

2. Open `/signup`.
3. Create a user with a real or configured test email inbox.
4. Open the verification link.
5. Complete organization onboarding.
6. Verify `/` renders the application shell.
7. Sign out and verify `/` redirects to `/login`.
8. Use `/forgot-password` and `/reset-password` with a configured email provider.

Do not claim delivery or callback testing succeeded if Supabase email configuration does not permit it.

## Known Limitations

- Supabase migrations have not been applied by this implementation.
- Email verification and password reset require dashboard configuration.
- Live authentication flows require real or disposable Supabase test users.
- Step 7 migration `20261226000500_auth_onboarding.sql` must be applied before organization onboarding will work.
- Team invitations and complete team management are outside this step.

## Membership Runtime Troubleshooting

If a server page reports `Unable to load organization memberships`, verify that the Supabase migrations have been applied. A live diagnostic should return:

- `PGRST205` if `public.organization_members` is missing.
- `PGRST202` if `public.get_my_memberships` is missing.

The application now queries `organization_members` directly and then loads authorized organization names with RLS. A successful empty membership query means the authenticated user needs onboarding. A Supabase error is logged as a database failure and displayed with a safe unavailable-state rather than being converted into an empty membership list.

Required migration recovery:

```bash
npx supabase db push
```

Apply migrations explicitly only after reviewing and approving the target environment.
