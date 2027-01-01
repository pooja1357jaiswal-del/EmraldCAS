# Outreach Management Engine Setup

## Architecture

Step 14 builds a multi-tenant, business-unit-scoped, approval-gated Outreach Management Engine directly onto the existing EMRALD CAS CRM, Research, and Knowledge Base infrastructure:

- **Shared CRM Foundation**: Uses existing `prospects`, `contacts`, `services`, `prospect_research_reports`, `prospect_research_findings`, `sales_templates`, `prospect_preferences`, and `activities` without duplicating CRM tables.
- **Database Schema (`20261226001300_outreach_management_schema.sql`)**:
  - `outreach_campaigns` & `outreach_campaign_prospects`
  - `outreach_messages` (tracks channel, content hash, approved content hash, approval metadata, provider message ID, delivery/reply timestamps, and Step 15 follow-up readiness fields)
  - `outreach_approvals` (immutable approval/rejection/invalidation audit trail)
  - `outreach_events` (lifecycle & webhook event log with `(provider, provider_event_id)` deduplication)
  - `communication_preferences` (channel & contact consent, lawful basis, opt-out, suppression, India TRAI DND & DPDP checks)
  - `channel_integrations` (non-secret status & capabilities)
  - `outreach_compliance_settings` (org rate limits, quiet hours, consent & TRAI enforcement)
- **Database Trigger Guard (`enforce_outreach_message_guards`)**: Automatically invalidates approval if message content or channel changes after approval, and blocks any transition to `sending`/`sent`/`delivered` without matching `approved_content_hash`.

## Provider Setup

Credentials are stored **exclusively** in server-side environment variables (never in `NEXT_PUBLIC_*` or the database):

### Email (Resend or SendGrid)
```bash
EMAIL_PROVIDER=resend # or sendgrid
EMAIL_PROVIDER_API_KEY=re_xxx
EMAIL_FROM_ADDRESS=sales@yourdomain.com
EMAIL_FROM_NAME=EMRALD CAS
EMAIL_WEBHOOK_SECRET=your_hmac_sha256_secret
```

### WhatsApp (Meta Cloud API or Twilio)
```bash
WHATSAPP_PROVIDER=whatsapp_cloud # or twilio
WHATSAPP_PROVIDER_API_KEY=your_token_or_auth_token
WHATSAPP_PHONE_NUMBER_ID=your_meta_phone_number_id
WHATSAPP_TWILIO_ACCOUNT_SID=ACxxx # if twilio
WHATSAPP_TWILIO_FROM=whatsapp:+91xxxxxxxxxx # if twilio
WHATSAPP_WEBHOOK_SECRET=your_hmac_sha256_secret
WHATSAPP_VERIFY_TOKEN=your_meta_verify_token
```

### LinkedIn & Instagram
- **LinkedIn**: Automated scraping, connection requests, and cold messaging are intentionally disabled by policy. Optional `LINKEDIN_ACCESS_TOKEN` verifies OAuth profile identity; outreach uses the approved copy & manual send log workflow.
- **Instagram**: Configure `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_BUSINESS_ACCOUNT_ID`, and `INSTAGRAM_WEBHOOK_SECRET` for Meta-approved messaging replies (requires recipient IGSID); cold DMs to `@handle` use the approved copy & manual send log workflow.

### Voice
```bash
VOICE_PROVIDER=voice_script_only # or twilio_voice
VOICE_PROVIDER_API_KEY=your_twilio_auth_token
VOICE_TWILIO_ACCOUNT_SID=ACxxx
VOICE_FROM_NUMBER=+91xxxxxxxxxx
VOICE_WEBHOOK_SECRET=your_hmac_sha256_secret
```

## Campaign & Approval Workflow

1. Create a campaign in `/outreach?section=campaigns`, filter CRM prospects by minimum lead score, and select targets.
2. Generate personalized drafts (1:1 in Composer or batch via `/api/outreach/campaigns/[id]/generate`). Every generated message starts as `draft`.
3. Salespeople can edit, regenerate, shorten, adjust tone/CTA, create alternative versions, or save as a reusable `sales_templates` record.
4. Submit drafts to the **Approval Queue** (`/outreach?section=approvals`).
5. Authorized roles (`owner`, `admin`, `manager`) inspect evidence and click **Approve** or **Reject**.
6. If any approved message is edited, both the application and PostgreSQL trigger reset `status` to `draft` and invalidate the approval.
7. Dispatch only approved messages from `/outreach?section=sent` via `/api/outreach/send` (idempotent claim prevents duplicate sends).
8. Manual send confirmation is restricted to LinkedIn and voice-script/manual workflows. Automated email and WhatsApp sends cannot be marked sent manually.

## Compliance Configuration (India-First + Global)

Before any dispatch, `checkCommunicationEligibility` verifies:
- Recipient destination exists for the selected channel.
- Neither `communication_preferences` nor CRM `prospect_preferences` marks the contact/prospect as `opted_out` or `suppressed`.
- Explicit consent or documented lawful basis is recorded (a public phone number or email alone does not grant marketing permission).
- **India (`IN`) checks**: `trai_dnd_checked` verification for WhatsApp/Voice, DPDP privacy notice tracking, and configurable quiet hours (default `21:00–09:00 Asia/Kolkata`).

## Webhooks & Rate Limits

- Webhook endpoints: `/api/outreach/webhooks/[channel]` (`email`, `whatsapp`, `instagram`, `voice`).
- Security: HMAC SHA-256 signature verification (`x-outreach-signature` / `x-hub-signature-256`), 5-minute replay timestamp check, and `(provider, provider_event_id)` unique index idempotency.
- Requires server-side `SUPABASE_SERVICE_ROLE_KEY` to persist inbound delivery/reply/opt-out webhook events into RLS-protected tables.
- Rate limits: Configurable hourly/daily organization limits and per-prospect cooldown hours in `outreach_compliance_settings`.

## Testing

```bash
node --import ./tests/ts-resolve-hook.mjs --test tests/outreach-management.test.ts
node --import ./tests/ts-resolve-hook.mjs --test tests/knowledge-base.test.ts
npx tsc --noEmit
npm run lint
npm run build
```
