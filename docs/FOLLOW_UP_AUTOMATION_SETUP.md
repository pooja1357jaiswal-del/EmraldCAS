# Follow-Up Automation & Smart Follow-Up Engine Setup

## Architecture

Step 15 adds a reply-aware, approval-gated follow-up automation engine integrated into EMRALD CAS's CRM, Research, Knowledge Base, and Outreach modules:

- **Database (`supabase/migrations/20261226001400_follow_up_automation_schema.sql`)**:
  - `follow_up_sequences` & `follow_up_sequence_steps` (reusable cadences per business unit with configurable approval policies, business-day scheduling, and stop conditions)
  - `follow_up_enrollments` (unique partial index prevents duplicate active/paused enrollment of the same prospect in the same sequence)
  - `follow_up_tasks` (linked to `prospects`, `contacts`, `outreach_campaigns`, `follow_up_enrollments`, `outreach_messages`; includes `worker_lock_id`, `locked_at`, `retry_count`, `next_retry_at`, and `idempotency_key`)
  - `follow_up_execution_logs` (immutable audit trail of scheduling, locking, approval blocks, compliance blocks, sends, failures, retries, pauses, and cancellations)
  - `follow_up_notifications` (organization & recipient-scoped alerts integrated into `AppShell`)
  - `follow_up_holidays` (configurable business holidays skipped when scheduling)
  - Extends `outreach_messages` with `reply_text`, `reply_summary`, `reply_classification`, and `reply_classified_by`.

## Required Environment Variables

```bash
# AI Follow-Up Generation & Reply Classification (server-side only)
AI_PROVIDER_API_KEY=
AI_PROVIDER_BASE_URL=
AI_PROVIDER_MODEL=

# Background Scheduler & Webhook Execution (server-side only; NEVER expose to browser)
SUPABASE_SERVICE_ROLE_KEY=
CRON_SECRET=
```

## Scheduler & Background Worker Setup

- **Endpoint**: `POST /api/follow-ups/scheduler`
- **Authentication**:
  - **Production Cron Mode**: `Authorization: Bearer <CRON_SECRET>` using `SUPABASE_SERVICE_ROLE_KEY`.
  - **Manual Manager/Admin Mode**: Authenticated `owner`, `admin`, or `manager` session scoped to their active organization & business unit.
- **How the scheduler works**:
  1. Promotes due `pending` tasks to `due` (and past-cutoff tasks to `overdue`) and creates deduplicated `due_today` / `overdue` notifications.
  2. Claims eligible tasks atomically via optimistic locking (`worker_lock_id` + `locked_at`), recovering stale locks after 10 minutes.
  3. Checks prospect conversion/archival and runs `checkCommunicationEligibility` (consent, opt-out, suppression, India TRAI DND, quiet hours, rate limits).
  4. **Enforces Human Approval**: Unapproved tasks are **never** sent. If a task lacks a draft, the scheduler prepares a draft (if AI is configured), sets `status = 'pending_approval'`, logs `approval_blocked`, and notifies the assigned salesperson.
  5. Dispatches only explicitly approved tasks whose linked `outreach_message` passes `approved_content_hash` verification via `dispatchApprovedOutreachMessage`.
  6. Retries transient `5xx` errors with exponential backoff (`retry_count < max_retries`) and notifies on failures.
- **Deployment Cron Example (Vercel / external cron runner)**:
  Configure an external scheduler (e.g., every 5–15 minutes) to `POST https://your-domain/api/follow-ups/scheduler` with header `Authorization: Bearer $CRON_SECRET`. Without a configured external cron + `SUPABASE_SERVICE_ROLE_KEY` + `CRON_SECRET`, background execution will not run automatically.

## Reply-Aware Webhook & Manual Inbound Handling

- Provider webhooks (`/api/outreach/webhooks/[channel]`) call `recordProviderWebhookEvent`, which routes `replied` events to `processInboundProspectReply` and `opted_out` events to `stopSequencesForProspect`.
- Genuine replies:
  1. Classify the reply (`interested`, `meeting_requested`, `wants_pricing`, `needs_more_info`, `objection`, `not_interested`, `contact_later`, `wrong_contact`, `out_of_office`, `unclear`).
  2. Record an inbound `outreach_messages` entry and CRM `activities` timeline entry.
  3. Automatically pause active enrollments (`stopped_reply`) and cancel unsent automated follow-up tasks.
  4. Notify the assigned salesperson.
- Channels without inbound webhook APIs (e.g., LinkedIn, phone calls) support manual inbound reply recording in `/follow-ups?section=replies` and clearly do not claim automated reply detection.

## Compliance & Approval Guarantees

- Prospect enrollment in sequences checks channel consent, opt-out, suppression, and India TRAI/DPDP rules before creating tasks.
- Opt-outs, suppression flags, and prospect conversions immediately stop active sequences and cancel unsent automated tasks.
- Editing any approved outreach draft automatically resets approval both in application logic and via PostgreSQL trigger `enforce_outreach_message_guards`.

## Testing

```bash
node --import ./tests/ts-resolve-hook.mjs --test tests/follow-up-automation.test.ts tests/outreach-management.test.ts tests/knowledge-base.test.ts
npx tsc --noEmit
npm run lint
npm run build
```
