# Supabase Setup & Membership Troubleshooting

## Configuration

Copy `.env.example` to `.env.local` and set:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
```

The project owner supplies real values manually. Never commit `.env.local`, add a real key to documentation, or invent credentials.

## Environment Validation

`src/lib/supabase/env.ts` validates both public variables. It fails with a configuration error if either variable is missing or the URL is not HTTPS.

## Applying Database Migrations (Required)

Versioned PostgreSQL migrations live in `supabase/migrations/` (`20261226000100` through `20261226001900`).

If you see **"Database migrations required"** (`PGRST205` / `PGRST202`) on `http://localhost:3000`:

### Option A: Supabase CLI (Recommended)

```powershell
cd "C:\xampp\htdocs\Emrald CAS\emrald-cas"
npx supabase login
npx supabase link --project-ref obmtbhmkwmsijjfhberg
npx supabase db push
```

### Option B: Supabase Dashboard SQL Editor

If CLI login is unavailable, open your Supabase project's **SQL Editor** and run the migration files in strict filename order:

1. `20261226000100_initial_core_schema.sql`
2. `20261226000200_crm_schema.sql`
3. `20261226000300_relationship_validation.sql`
4. `20261226000400_rls_policies.sql`
5. `20261226000500_auth_onboarding.sql`
6. `20261226000600_organization_business_unit_settings.sql`
7. `20261226000700_crm_extensions.sql`
8. `20261226000800_membership_runtime_recovery.sql`
9. `20261226000900_discovery_schema.sql`
10. `20261226001000_ai_research_schema.sql`
11. `20261226001100_knowledge_base_schema.sql`
12. `20261226001200_knowledge_base_enhancements.sql`
13. `20261226001300_outreach_management_schema.sql`
14. `20261226001400_follow_up_automation_schema.sql`
15. `20261226001500_conversation_intelligence_schema.sql`
16. `20261226001600_meeting_management_schema.sql`
17. `20261226001700_deal_proposal_management_schema.sql`
18. `20261226001800_payment_invoicing_onboarding_schema.sql`
19. `20261226001900_auth_membership_hardening.sql`

> Note: `20261226001900_auth_membership_hardening.sql` automatically backfills `public.profiles` for existing `auth.users`, installs the `on_auth_user_created` trigger, ensures `create_organization()` and `get_my_memberships()` are hardened, and reloads PostgREST's schema cache (`NOTIFY pgrst, 'reload schema'`).

## Membership & Onboarding Flow

1. Unauthenticated requests redirect to `/login`.
2. Authenticated users call `getOrganizationMemberships()` (`src/lib/auth/authorization.ts`), which queries `get_my_memberships()` RPC first (with safe table fallback if the RPC is absent) and distinguishes:
   - Active membership(s) -> enters EMRALD CAS dashboard (`AppShell`).
   - Zero memberships -> redirects to `/onboarding` to create an organization via `create_organization()`.
   - Database / schema / permission / network error -> renders `MembershipErrorState` with a diagnostic code and **Retry** / **Sign out** actions without hiding the error.
3. Users who already have an active membership and visit `/onboarding` are redirected back to `/`.

## Security Rules

- Never disable Row Level Security.
- Never place `SUPABASE_SERVICE_ROLE_KEY` in `NEXT_PUBLIC_*` or browser code.
- `create_organization()` uses `auth.uid()` server-side and prevents duplicate owner organizations on retry.
