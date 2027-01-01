# EMRALD CAS — Workflow Catalog (14 Standard Workflows)

| Key | Category | Trigger | Purpose |
| --- | --- | --- | --- |
| `lead_discovery_import` | Acquisition | manual | Import verified discovery batches into CRM prospects |
| `ai_prospect_research` | Intelligence | event | Structured public-data prospect research |
| `lead_qualification_scoring` | Acquisition | event | Score prospects against business profile rules |
| `personalized_outreach_generation` | Outreach | manual | Generate channel drafts (always stored as draft) |
| `human_approval_outbound_sending` | Outreach | event | Dispatch approved, consent-eligible messages |
| `inbound_reply_processing` | Conversations | webhook | Record verified replies & pause sequences |
| `conversation_intelligence` | Conversations | event | Intent, sentiment, objection & next-action analysis |
| `automated_follow_up_scheduling` | Follow-ups | schedule | Process due follow-up tasks idempotently |
| `meeting_booking_reminders` | Meetings | schedule | Send 24h/1h/15m meeting reminders |
| `deal_proposal_notifications` | Deals | event | Notify on proposal views, approvals & deal outcomes |
| `payment_invoice_notifications` | Finance | schedule | Due invoice reminders & verified payment alerts |
| `client_onboarding` | Operations | event | Seed business-profile onboarding checklists |
| `internal_team_notifications` | Notifications | event | Route high-priority SLA & approval alerts |
| `analytics_reporting` | Analytics | schedule | Aggregate genuine database metrics |
