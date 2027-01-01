# EMRALD CAS — Deal Pipeline, Proposal Management & Negotiation Setup (Step 18)

## Architecture

- **Routes**:
  - `/deals` — Kanban & Table pipeline, currency-isolated forecasting, deal detail tabs (Overview, Proposals, Negotiations, AI Intelligence, Close Won/Lost, Notes, History).
  - `/proposals` — Decimal-safe Proposal Builder, AI draft assistant, internal approvals, discount approval queue & policies, printable PDF export (`window.print()`), and secure share link generation.
  - `/p/[token]` — Public client-facing proposal viewer and manual acceptance/rejection form (outside auth middleware in `proxy.ts`).
- **Database Migration**: `supabase/migrations/20261226001700_deal_proposal_management_schema.sql` (extends `services`, `deals`, `follow_up_notifications`; creates 13 RLS-protected tables).
- **Monetary Precision**: `src/lib/deals/money.ts` performs all line-item, discount, tax, weighted deal value, and currency-grouped forecast calculations in integer minor units (paise/cents), keeping one-time, monthly, and annual amounts separate.

## Key Security & Compliance Rules

- Share tokens are generated with 24 random bytes and stored **only as SHA-256 hashes** (`proposal_share_links.token_hash`).
- Opening a public proposal link records a `viewed` event and **never** marks the proposal accepted.
- Acceptance preserves the exact immutable `proposal_versions.id` on `deals.accepted_proposal_version_id`.
- Public proposal pages never expose internal notes, deal commentary, or unrelated CRM records.
- Discount thresholds (`discount_approval_policies`) require manager or owner approval above configured limits; AI never approves discounts.
- Closed Won updates prospect lifecycle to `converted` and creates an onboarding handoff activity; invoicing/payment collection is deferred to Step 19.

## Required Environment Variables

```env
SUPABASE_SERVICE_ROLE_KEY=your_server_only_service_role_key   # Required for /p/[token]
AI_PROVIDER_API_KEY=your_ai_api_key                           # Optional for AI drafts/intelligence
AI_PROVIDER_BASE_URL=https://api.openai.com/v1
AI_PROVIDER_MODEL=gpt-4o-mini
```

## Verification Commands

```bash
node --import ./tests/ts-resolve-hook.mjs --test tests\deal-proposal-management.test.ts
npx tsc --noEmit
npm run lint
npm run build
```

## Known Limitations

- E-signature provider integration (DocuSign / Leegality / etc.) is not connected; manual web acceptance with audit trail is implemented.
- Remote Supabase migrations (`001100`–`001700`) and live multi-user Postgres RLS verification require `SUPABASE_ACCESS_TOKEN` / network access.
