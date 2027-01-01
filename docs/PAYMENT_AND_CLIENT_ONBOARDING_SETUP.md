# EMRALD CAS — Payment Management, Invoicing & Client Onboarding Setup (Step 19)

## Architecture

- **Routes**:
  - `/finance` — Currency-isolated Financial Summary (invoiced vs cash received vs outstanding vs refunded), GST-aware Invoice Creator, Manual Payment & Refund Ledger, Recurring Subscriptions, Gateway Status.
  - `/clients` — Active client records converted from Closed Won deals (duplicate-safe).
  - `/onboarding-projects` — 9-stage client onboarding tracker with business-unit checklists (`EMERALD TECHNOLOGIES`, `SOLARCONNECT`, `AUTOCLINIC`).
- **Database Migration**: `supabase/migrations/20261226001800_payment_invoicing_onboarding_schema.sql` (14 RLS-protected tables, atomic `next_invoice_number()`, `prevent_issued_invoice_mutation` trigger, immutable `payment_events` trigger, private `client-documents` bucket).
- **APIs**:
  - `POST /api/payments/webhooks/razorpay` — HMAC-SHA256 verified webhook endpoint.
  - `POST /api/payments/webhooks/stripe` — Stripe signature verified webhook endpoint.
  - `POST /api/finance/reminders` — Deduplicated payment reminder runner (cron bearer secret or manager/admin).

## Required Environment Variables

```env
# Server-only keys (NEVER expose to frontend)
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
CRON_SECRET=your_cron_secret

# Optional payment gateways (manual bank/UPI ledger works without these)
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
```

## Financial Integrity & Compliance Rules

- All GST and monetary calculations use integer minor units (`toMinorUnits` / `fromMinorUnits`).
- Mixed currencies are **never** summed into one total.
- Draft and cancelled invoices are excluded from invoiced/collected totals.
- Issued invoices cannot have monetary totals or invoice numbers mutated directly (enforced by PostgreSQL trigger).
- `payment_events` rows are immutable (UPDATE/DELETE blocked by trigger).
- Pending payment reminders stop automatically once an invoice is marked `paid`.
- Tax rates and GST applicability are configurable per invoice line; statutory compliance requires review by your finance/legal advisor.
- Recurring subscriptions never auto-charge unless `mandate_authorized` is explicitly confirmed and supported by a live gateway.

## Verification Commands

```bash
node --import ./tests/ts-resolve-hook.mjs --test tests\payment-invoicing-onboarding.test.ts
npx tsc --noEmit
npm run lint
npm run build
```

## Known Limitations

- Live Razorpay / Stripe checkout & automated webhook reconciliation require merchant account credentials.
- Remote Supabase migrations (`001100`–`001800`) and live multi-user RLS execution require `SUPABASE_ACCESS_TOKEN` / network access.
