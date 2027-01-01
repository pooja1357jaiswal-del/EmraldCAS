# EMRALD CAS — Central AI Architecture

1. **Context Grounding**: `runCentralAiOrchestration()` retrieves scoped Business Profile context via `getBusinessContextForAi()` (Step 20), plus optional prospect, research, conversation summary, and approved knowledge documents.
2. **Untrusted Data Framing**: User prompts, prospect fields, and objection texts are scanned by `detectPromptInjectionSignals()` and wrapped as untrusted JSON fields inside the system prompt.
3. **Structured Output**: All model outputs are parsed against `aiStructuredResponseSchema` (Zod) separating `verifiedFactsUsed`, `hypothesesOrAssumptions`, `missingInformation`, `outreachDraft`, `objectionAnalysis`, and `recommendedActions`.
4. **Usage Observability**: Real provider token counts, latency, and indicative USD cost are recorded in `ai_usage_logs` only when the provider actually responds.
