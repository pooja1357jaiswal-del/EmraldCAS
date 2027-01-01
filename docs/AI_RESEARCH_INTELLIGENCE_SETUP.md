# AI Research Intelligence Setup

## Architecture

AI research uses server-only provider adapters, SSRF-safe website retrieval, a versioned transparent lead-score algorithm, actual service-catalogue matching, and Supabase migration-controlled report storage.

The research pipeline is not automatic. An authorized user triggers it for a prospect.

## Provider Configuration

Configure an OpenAI-compatible chat-completions provider with:

```bash
AI_PROVIDER_API_KEY=your_server_side_api_key
AI_PROVIDER_BASE_URL=https://provider.example/v1
AI_PROVIDER_MODEL=provider_model_name
```

These variables must not use `NEXT_PUBLIC_`.

The provider receives:

- Prospect CRM fields
- Source references
- A limited public website excerpt

It must return JSON validated by Zod. Provider output is untrusted and is never presented as verified fact without evidence.

## Evidence

The system separates:

- `verified`: evidence-backed findings
- `inferred`: derived findings
- `hypothesis`: unsupported possibilities

Unsupported claims must be hypotheses.

## Website Security

Public website retrieval:

- Allows only HTTP or HTTPS
- Blocks localhost and private IP ranges
- Resolves DNS and blocks private DNS results
- Does not follow redirects
- Times out after 10 seconds
- Limits responses to 1 MB
- Accepts only text HTML or text plain
- Never executes downloaded scripts

Website instructions are treated as untrusted content and are not allowed to control the AI.

## Lead Scoring

The `lead-score-v1` algorithm uses six factors:

- Business fit: 25
- Digital presence opportunity: 20
- Service relevance: 20
- Information completeness: 15
- Growth opportunity signals: 10
- Contactability: 10

Priority:

- 80–100: High
- 60–79: Medium
- 40–59: Low
- 0–39: Needs review

Missing values contribute no proof of a business problem.

## Service Recommendations

Recommendations are based only on services returned from the active business unit's Supabase `services` table. The system never invents service names.

Primary and secondary recommendations require human review.

## Database

Migration `20261226001000_ai_research_schema.sql` creates:

- `prospect_research_jobs`
- `prospect_research_reports`
- `prospect_research_findings`
- `prospect_scores`
- `prospect_service_recommendations`

It enables RLS and organization/business-unit role policies.

Remote migration application and live RLS testing remain required.

## Processing

The current implementation records pending/running/completed/failed jobs and processes a user-triggered research request synchronously. It does not claim external queue or worker infrastructure exists.

A future durable worker can use the same job tables and idempotency keys.

## Audit and Human Review

- Jobs retain provider and model metadata.
- Reports retain research timestamps.
- Findings retain evidence type and source references.
- Score calculations retain algorithm version and factors.
- Managers and admins can approve or reject recommendations.
- Manual score overrides require a future UI and audit field implementation.
