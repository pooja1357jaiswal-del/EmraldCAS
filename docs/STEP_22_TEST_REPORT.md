# Step 22 Test Report

## Executed Tests (`tests/step22-ai-sales-assistant.test.ts`)
1. Prompt-injection detection across instruction override, secret exfiltration, and approval bypass patterns.
2. Allowlisted action registry: rejects unconfirmed actions, non-allowlisted actions (`issue_refund`), and cross-org prospect access (`404`).
3. Central AI orchestration: returns `503` when unconfigured, validates structured JSON against a local mock OpenAI server, logs `ai_usage_logs` and `ai_recommendations`.
4. Step 22 migration RLS & table checks (`20261226002200_ai_sales_assistant_intelligence.sql`).

## Known Limitations
- `20261226002200_ai_sales_assistant_intelligence.sql` has not yet been executed on the remote Supabase project (`obmtbhmkwmsijjfhberg`).
- Live LLM responses require `AI_PROVIDER_API_KEY`, `AI_PROVIDER_BASE_URL`, and `AI_PROVIDER_MODEL` in `.env.local`.
