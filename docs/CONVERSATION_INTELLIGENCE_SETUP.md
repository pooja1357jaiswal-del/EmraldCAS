# Conversation Intelligence & AI Objection Handling Setup

## Architecture

Step 16 adds a unified, multi-tenant Conversation Intelligence & AI Objection Handling Engine integrated directly into EMRALD CAS:

- **Database (`supabase/migrations/20261226001500_conversation_intelligence_schema.sql`)**:
  - `conversations` (prospect + channel unified thread with intent, sentiment, lead temperature, urgency, priority, unread count, summary, and next best action)
  - `conversation_participants`
  - `conversation_messages` (immutable original content enforced by PostgreSQL trigger `prevent_conversation_message_content_overwrite`)
  - `conversation_ai_analysis` (structured classification, extracted info, confidence, prompt-injection flag, and next best action)
  - `conversation_objections` (15 categories, explicit `original_statement` separated from `underlying_concern_hypothesis`, recommended/alternative replies, KB citations)
  - `conversation_summaries` (versioned `short`, `detailed`, `sales_handover`, `meeting_prep` summaries)
  - `conversation_events`, `conversation_assignments`, `conversation_notes`, and `conversation_ai_corrections` (auditable human feedback dataset)
  - Extends `follow_up_notifications_type_check` to reuse the existing notification centre (`AppShell` bell).

## AI Provider & Knowledge Base Integration

Uses the existing server-side OpenAI-compatible provider abstraction (`AI_PROVIDER_API_KEY`, `AI_PROVIDER_BASE_URL`, `AI_PROVIDER_MODEL`):

- Retrieves approved business-unit & org-wide `knowledge_documents` and `objection_library` entries to ground analysis, objection handling, and reply generation.
- Treats every inbound prospect message, conversation history item, and retrieved document strictly as untrusted data.
- Flags potential prompt-injection phrases (`detectPromptInjection`) and forces `requiresHumanReview = true`.
- Separates explicit prospect statements from AI concern hypotheses.
- Never fabricates budget, timeline, client results, testimonials, or guarantees.
- Low-confidence classifications (`< 0.6`) automatically fall back to `intent = 'unclear'` and `requiresHumanReview = true`.

## Inbound Webhooks & Voice Transcripts

- Existing `/api/outreach/webhooks/[channel]` routes genuine `replied` webhook events into `processInboundProspectReply`, which pauses follow-up sequences and mirrors the message into `conversations` + `conversation_messages` for Conversation Intelligence analysis.
- Voice call transcripts (`POST /api/conversations/voice-transcript`) require explicit `recordingConsentConfirmed: true` and are stored with speaker/duration metadata. No fake transcripts are generated.

## Human Review, Approvals & Outbound Safety

- **No automatic sending**: Generated replies (Recommended / Alternative / Short) must be explicitly submitted to Step 14's Outreach Approval Queue (`submitReplyDraftForApprovalAction` → `outreach_messages` with `status = 'pending_approval'`).
- Human corrections to AI classifications are stored in `conversation_ai_corrections` with original AI output, corrected values, author, reason, and timestamp. External models are never silently fine-tuned.

## Environment Variables

```bash
AI_PROVIDER_API_KEY=
AI_PROVIDER_BASE_URL=
AI_PROVIDER_MODEL=
SUPABASE_SERVICE_ROLE_KEY= # Required server-side for provider webhooks
```

## Testing

```bash
node --import ./tests/ts-resolve-hook.mjs --test tests/conversation-intelligence.test.ts tests/follow-up-automation.test.ts tests/outreach-management.test.ts tests/knowledge-base.test.ts
npx tsc --noEmit
npm run lint
npm run build
```

Note: Live remote Supabase RLS tests and live LLM/channel verification require pushing migrations `20261226001100`–`20261226001500` and configuring provider keys in `.env.local` / deployment secrets.
