# AI Security, Autonomy & Approvals

- **Autonomy Levels (1–5)**: Default is **Level 4 (Execute with approval)** (`ai_autonomy_policies`).
- **Allowlisted Actions Only**: `create_crm_note`, `create_follow_up_task`, `create_outreach_draft`, `create_meeting_draft`, `update_prospect_qualification`.
- **Prohibited AI Actions**: AI can never modify financial records, issue refunds, commit pricing/contracts, bypass RLS, or auto-send outbound communications.
- **Idempotency & Audit**: Every execution records an `idempotency_key`, `approved_by`, and result in `ai_action_executions`.
