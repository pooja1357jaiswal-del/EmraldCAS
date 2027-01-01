# Step 20 Test Report

## Executed Tests (`tests/step20-n8n-business-profiles.test.ts`)
1. **Universal Business Profile Schema & Onboarding Completion**: Validates arbitrary business types (e.g., Clinic, Agency, SaaS) and 10-step completion calculation.
2. **Business Context Engine Isolation**: Verifies scoped retrieval for `org-1` / `bp-1` and `404` rejection when `org-2` requests `bp-1`.
3. **n8n Disconnected State & Live Mock Retry**: Verifies `not_configured` when env vars are missing, and tests live HTTP health + transient-502 exponential-backoff retry against a local mock HTTP server.
4. **Webhook HMAC Verification & 14-Workflow Catalog**: Verifies valid/tampered `x-n8n-signature` HMAC-SHA256 checks and 14 catalog entries.
5. **Idempotent Migration & RLS Check**: Verifies `20261226002000_n8n_universal_business_profiles.sql` uses non-destructive `IF NOT EXISTS` clauses and enables RLS on all 4 new tables.

## Known Limitations
- `20261226002000_n8n_universal_business_profiles.sql` has not yet been executed on the remote Supabase instance (`obmtbhmkwmsijjfhberg`) and requires user execution in Supabase SQL Editor.
- Live n8n server execution is unverified until `N8N_BASE_URL` and `N8N_API_KEY` are configured.
