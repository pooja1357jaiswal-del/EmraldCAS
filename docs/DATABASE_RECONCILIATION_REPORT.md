# Database Reconciliation Report

No remote database reconciliation was performed.

Previous migration inconsistency indicates the need for a forward-only review against the live Supabase project.

Do not run reset, drop, or combined migration operations. Compare:

- Existing schema objects
- Migration history
- Applied table names and constraints
- RLS policies
- RPCs and triggers

Create or adjust only forward repair migrations after remote inspection.
