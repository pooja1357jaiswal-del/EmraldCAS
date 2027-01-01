# EMRALD CAS — Step 19 Audit Report
**Date:** 2026-12-30  
**Scope:** Payment Management, Invoicing & Client Onboarding System

## 1. Existing Architecture & Dependencies
| Area | Status | Notes |
| --- | --- | --- |
| Auth & Roles | Implemented (local) | Reuses existing `owner`, `admin`, `manager`, `sales`, `researcher`, `viewer` roles from `src/lib/auth/authorization.ts`. No conflicting role system added. |
| Steps 13–18 (KB, Outreach, Follow-Ups, Conversations, Meetings, Deals/Proposals) | Implemented & tested locally | 19/19 automated tests pass; `tsc`, `eslint`, and `next build` (54 routes) green. |
| Decimal-Safe Money Library | Implemented (`src/lib/deals/money.ts`) | Reusable `toMinorUnits`, `fromMinorUnits`, `formatCurrency` integer minor-unit math. |
| Notification Centre | Implemented in `001400`–`001700` | Reusable `follow_up_notifications` table & helper extended with finance/onboarding alert types. |
| Supabase Storage | Exists for KB (`001200`) | New private `client-documents` bucket defined in `001800` migration with org-scoped policies. |
| Payment Gateways | Not configured | No `RAZORPAY_*` or `STRIPE_*` keys in `.env.local`. Modular provider abstraction built with HMAC-SHA256 webhook verification. |

## 2. Missing Structures Added in `20261226001800_payment_invoicing_onboarding_schema.sql`
1. `clients` (unique per `deal_id` / `prospect_id` within org to prevent duplicates)
2. `client_services`
3. `invoice_number_sequences` (atomic concurrency-safe counter function `next_invoice_number`)
4. `invoices` (supports GSTIN, legal name, place of supply, CGST/SGST/IGST, status lifecycle, immutable issued-invoice guard trigger `prevent_issued_invoice_mutation`)
5. `invoice_items` (HSN/SAC, tax-inclusive/exclusive flag, decimal precision)
6. `payments` (supports full, partial, multiple per invoice, gateway references, reconciliation)
7. `payment_events` (immutable audit trail — update/delete blocked by trigger)
8. `payment_refunds`
9. `payment_milestones`
10. `subscriptions` (monthly, quarterly, half-yearly, annual recurring billing)
11. `payment_reminders` (deduplicated schedule stopped automatically when invoice is paid/cancelled/void)
12. `onboarding_projects`
13. `onboarding_tasks`
14. `client_documents` (metadata pointing to private `client-documents` storage bucket)

## 3. Environment Blockers
- `.env.local` contains only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- No Docker/Podman, no `SUPABASE_ACCESS_TOKEN`, and sandbox blocks DNS to remote Supabase.
- No `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `STRIPE_SECRET_KEY` / `CRON_SECRET` / `SUPABASE_SERVICE_ROLE_KEY`.
- Remote migrations (`001100`–`001800`) and live Postgres RLS tests are **BLOCKED** in this sandbox and must be executed by the operator.
