# EMRALD CAS — Step 20 Implementation Overview

## Scope
Step 20 delivers:
1. **Universal Business Profile Architecture** (`/business-units`) extending `public.business_units` so EMRALD CAS supports any business, agency, clinic, SaaS, consultant, or solo founder without hardcoded tenants.
2. **10-Step Business Profile Onboarding** with incremental progress saving, skip support for optional steps, and onboarding completion tracking.
3. **Central Business Context Engine** (`src/lib/business-profiles/context-engine.ts` + `GET /api/business-profiles/context`) scoped strictly by `organization_id` and `business_profile_id`.
4. **n8n Automation Engine** (`/automation`, `/api/automation/*`) with server-side credentials, health checks, 14-workflow catalog, exponential-backoff retries, idempotency keys, and HMAC-SHA256 webhook verification.

## Authority & Security Model
- **Next.js + Supabase** remain the sole authority for users, auth, organizations, permissions, business profiles, approvals, and financial records.
- n8n never receives database credentials or bypasses human approval for outbound communications.
- Migration `20261226002000_n8n_universal_business_profiles.sql` is fully idempotent (`ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`) and safe for the live database.
