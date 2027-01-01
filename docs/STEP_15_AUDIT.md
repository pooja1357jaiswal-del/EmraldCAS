# Step 15 Pre-Implementation Audit (`STEP_15_AUDIT.md`)

**Date:** 2026-12-28  
**Project Root:** `C:\xampp\htdocs\Emrald CAS\emrald-cas`

---

## 1. Summary of Current State

| Domain | Status | Evidence & Notes |
|---|---|---|
| Authentication & Session Management | Implemented (code); remote verification blocked | `src/lib/auth/authorization.ts`, `src/lib/supabase/server.ts`, `proxy.ts`, `(auth)` pages exist. `getOrganizationMemberships()` queries `organization_members` and `organizations` via authenticated Supabase SSR client. |
| Organization & Business-Unit Isolation | Implemented (code + SQL) | `getActiveBusinessUnitContext()` uses `emrald-active-business-unit` cookie validated against `business_units` for the user's organization. |
| Supabase Migrations & RLS | Created locally; remote application unverified/blocked | 13 SQL migrations exist (`20261226000100` through `20261226001300`). Local Docker/Podman is not installed, `supabase` CLI lacks an access token (`AccessTokenRequiredError`), and the sandbox environment blocks outbound DNS (`ENOTFOUND obmtbhmkwmsijjfhberg.supabase.co`). |
| CRM Prospects, Contacts, Activities, Notes | Implemented | `prospects` (includes `next_follow_up_at`, `last_contacted_at`, `assigned_to`, `lead_score`, `notes`), `contacts`, `activities`, and `prospect_preferences` exist in `20261226000200` + `000700`. |
| AI Research & Lead Scoring | Implemented (requires `AI_PROVIDER_*`) | `prospect_research_jobs`, `prospect_research_reports`, `prospect_research_findings`, `prospect_scores`, `prospect_service_recommendations` + `src/lib/research/research-service.ts`. Runs synchronously when triggered; no external cron worker. |
| Sales Knowledge Base & RAG | Implemented (code + tests); migrations pending remote push | `20261226001100` + `001200`, `file-parser.ts`, `ai-provider.ts`, `ingestion-service.ts`, `rag-service.ts`, `/knowledge`, `/api/knowledge/*`. Verified with local HTTP mock + in-memory Supabase tests. |
| Outreach Campaigns, Messages & Approvals | Implemented (code + tests); migrations pending remote push | `20261226001300`, `providers/*`, `compliance-service.ts`, `message-generator.ts`, `approval-service.ts`, `outreach-service.ts`, `/outreach`, `/api/outreach/*`. Enforces human approval + content hash integrity + compliance checks. |
| Communication Provider Integrations | Implemented adapters; unconfigured in `.env.local` | Resend/SendGrid, WhatsApp Cloud/Twilio, Meta Instagram, Twilio Voice, and LinkedIn manual workflow exist in `src/lib/outreach/providers/*`. `.env.local` only sets `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. |
| Notifications | Partially implemented (static placeholder in `AppShell`) | `src/components/layout/app-shell.tsx` renders a static bell menu (`0 / No notifications`) with no database backing yet. |
| Background Scheduler / Cron Worker | Missing | No scheduled worker or cron endpoint exists yet for executing time-based follow-up tasks or sequence progressions. |

---

## 2. Dependencies & Gaps Impacting Step 15

1. **Remote Database Migration & Live Membership Verification**:
   - Cannot confirm live remote table presence or `getOrganizationMemberships()` runtime execution from this environment because Docker is absent, `supabase login` is not configured, and sandboxed network blocks remote Supabase DNS.
   - **Action**: Keep all Step 15 UI/queries resilient when migrations are not yet applied (`unavailable` banner with zero fabricated metrics), and document exact `supabase db push` steps.
2. **Notification Centre**:
   - `AppShell` currently has a static notification dropdown. Step 15 will add `follow_up_notifications` (organization & user-scoped with RLS) plus `/api/follow-ups/notifications` so the existing `AppShell` bell displays real unread notifications (due today, overdue, replies, interested leads, failed sends, approval requests) and lets users mark them read.
3. **Background Job / Scheduler Architecture**:
   - Existing `prospect_research_jobs` and `knowledge_processing_jobs` run synchronously on request.
   - Step 15 requires a production-compatible server-side scheduler with atomic task claiming/locking, idempotency keys, business-day/holiday/timezone awareness, retry policies, and cron authentication (`CRON_SECRET`) via `/api/follow-ups/scheduler` + `src/lib/follow-ups/scheduler-service.ts`.
   - Without an external cron trigger (e.g., Vercel Cron, Supabase pg_cron, or server cron) + `SUPABASE_SERVICE_ROLE_KEY`, automated background dispatch will not fire on its own; we will clearly surface scheduler configuration status and never claim background execution is active unless configured.
4. **Reply-Aware Webhook Integration**:
   - `/api/outreach/webhooks/[channel]` currently records `replied` and `opted_out` into `outreach_events` and `outreach_messages`.
   - Step 15 must hook `recordProviderWebhookEvent` cleanly into the follow-up engine (`handleInboundReplyForFollowUps` and `stopSequencesOnOptOut`) so genuine replies pause active sequences, cancel incompatible unsent automated tasks, notify the assigned salesperson, and support AI reply classification.
5. **Sidebar Navigation**:
   - `src/components/layout/app-shell.tsx` already has `Tasks` and `Meetings` placeholders under `Relationship` and `Outreach`/`Approvals` under `Outreach`/`Acquisition`. Step 15 will wire `/follow-ups` (Follow-ups & Sequences) cleanly into `AppShell` and link from CRM Prospect Detail (`/crm/prospects/[id]`).

---

## 3. Safe Integration Plan

- **Do not duplicate** `prospects`, `contacts`, `activities`, `outreach_messages`, `outreach_approvals`, `outreach_events`, or `communication_preferences`.
- Create additive migration `supabase/migrations/20261226001400_follow_up_automation_schema.sql` with:
  - `follow_up_sequences`
  - `follow_up_sequence_steps`
  - `follow_up_enrollments`
  - `follow_up_tasks`
  - `follow_up_execution_logs`
  - `follow_up_notifications`
  - `follow_up_holidays` (configurable business holidays/days per org)
- Reuse Step 14's `outreach_messages` (linked via `outreach_message_id` on `follow_up_tasks`), `processApprovalDecisions`, `dispatchApprovedOutreachMessage`, and `checkCommunicationEligibility` so **no follow-up can bypass human approval or consent/opt-out/TRAI compliance**.

## 4. Step 15 Implementation Status

- Dedicated `/follow-ups` dashboard added.
- Server actions added for manual tasks, sequence enrollment, pause/resume/cancel, and reply recording.
- Scheduler endpoint added at `/api/follow-ups/scheduler`.
- Notification API added at `/api/follow-ups/notifications`.
- Reply and opt-out webhooks stop active follow-ups and create notifications.
- Live database, scheduler, and provider execution remain blocked until migrations and secrets are configured.
