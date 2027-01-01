import type { SupabaseClient } from "@supabase/supabase-js";
import { generateEmbeddings, getKnowledgeAIConfigStatus } from "../knowledge/ai-provider";
import { resolveBusinessUnitFocusTopics } from "../knowledge/constants";
import { generatedAiDraftSchema, type GeneratedAiDraft } from "./schemas";
import type { OutreachChannel } from "./types";

export interface GeneratePersonalizedOutreachInput {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnit: {
    id: string;
    name: string;
    slug: string;
    industry: string | null;
    description: string | null;
  };
  userId: string;
  prospectId: string;
  contactId?: string;
  templateId?: string;
  channel: OutreachChannel;
  tone: string;
  customCta?: string;
  customInstructions?: string;
  linkedinSubtype?: "connection_request" | "post_connection_follow_up";
  mode:
    | "generate"
    | "regenerate"
    | "shorten"
    | "change_tone"
    | "change_cta"
    | "alternative_version";
  existingSubject?: string;
  existingBody?: string;
}

const CHANNEL_GUIDELINES: Record<OutreachChannel, string> = {
  whatsapp:
    "WHATSAPP: Natural conversational opening, short (under 100 words), one concrete verified observation about the business, concise value proposition, simple low-friction CTA. subject must be null.",
  email:
    "EMAIL: Clear non-clickbait subject line, personalized introduction, business-specific relevance grounded in facts/research, clear value proposition, short supporting explanation, appropriate CTA, professional sign-off.",
  linkedin:
    "LINKEDIN: Professional, concise, relevant peer-to-peer note. Respect 300-char limit when connection_request; conversational follow-up when post_connection_follow_up. subject must be null.",
  instagram:
    "INSTAGRAM: Natural opening, relevant context from their business presence, short conversation starter (under 70 words). subject must be null.",
  voice:
    "VOICE: Populate voiceScript with openingScript, reasonForCalling, discoveryQuestions[], qualificationQuestions[], objectionResponses[{objection, response}], meetingRequest; also provide a readable summary in body.",
};

export async function generatePersonalizedOutreachMessage(
  input: GeneratePersonalizedOutreachInput,
): Promise<
  | {
      ok: true;
      draft: GeneratedAiDraft;
      provider: string;
      model: string;
      personalizationContext: Record<string, unknown>;
      usage: { inputTokens: number; outputTokens: number; estimatedCostUsd: number };
    }
  | { ok: false; statusCode: number; error: string }
> {
  const aiStatus = getKnowledgeAIConfigStatus();
  if (!aiStatus.chatConfigured) {
    return {
      ok: false,
      statusCode: 503,
      error:
        "AI message generation requires AI_PROVIDER_API_KEY, AI_PROVIDER_BASE_URL, and AI_PROVIDER_MODEL configured server-side. You can still write or select an approved template manually.",
    };
  }

  // 1. Load Prospect, Contact, Research, Service Recommendation, Playbooks, Knowledge & History
  const [
    prospectRes,
    contactRes,
    reportRes,
    recommendationsRes,
    servicesRes,
    playbooksRes,
    historyRes,
    templateRes,
  ] = await Promise.all([
    input.supabase
      .from("prospects")
      .select(
        "id, business_name, website, industry, business_type, description, city, state, country, phone, email, verification_status, qualification_status, lead_score, notes",
      )
      .eq("id", input.prospectId)
      .eq("organization_id", input.organizationId)
      .eq("business_unit_id", input.businessUnit.id)
      .is("archived_at", null)
      .maybeSingle(),
    input.contactId
      ? input.supabase
          .from("contacts")
          .select("id, full_name, designation, email, phone")
          .eq("id", input.contactId)
          .eq("prospect_id", input.prospectId)
          .eq("organization_id", input.organizationId)
          .maybeSingle()
      : input.supabase
          .from("contacts")
          .select("id, full_name, designation, email, phone")
          .eq("prospect_id", input.prospectId)
          .eq("organization_id", input.organizationId)
          .order("is_primary", { ascending: false })
          .limit(1)
          .maybeSingle(),
    input.supabase
      .from("prospect_research_reports")
      .select(
        "id, executive_summary, business_profile, digital_presence, challenges, opportunities, sales_angle, discovery_questions, research_confidence",
      )
      .eq("prospect_id", input.prospectId)
      .eq("organization_id", input.organizationId)
      .eq("business_unit_id", input.businessUnit.id)
      .order("research_timestamp", { ascending: false })
      .limit(1)
      .maybeSingle(),
    input.supabase
      .from("prospect_service_recommendations")
      .select("recommended_service_id, reason, sales_angle, confidence, status")
      .eq("prospect_id", input.prospectId)
      .eq("organization_id", input.organizationId)
      .eq("business_unit_id", input.businessUnit.id)
      .order("is_primary", { ascending: false })
      .limit(3),
    input.supabase
      .from("services")
      .select("id, name, category, target_customer, description, pricing_model, starting_price, currency")
      .eq("organization_id", input.organizationId)
      .eq("business_unit_id", input.businessUnit.id)
      .eq("status", "active")
      .limit(10),
    input.supabase
      .from("sales_playbooks")
      .select("id, title, four_cs_stage, objective, example_scripts, source_references")
      .eq("organization_id", input.organizationId)
      .eq("status", "approved")
      .or(`business_unit_id.is.null,business_unit_id.eq.${input.businessUnit.id}`)
      .limit(6),
    input.supabase
      .from("outreach_messages")
      .select("id, channel, status, subject, body, sent_at, last_outcome, created_at")
      .eq("prospect_id", input.prospectId)
      .eq("organization_id", input.organizationId)
      .order("created_at", { ascending: false })
      .limit(5),
    input.templateId
      ? input.supabase
          .from("sales_templates")
          .select("id, title, channel, template_text")
          .eq("id", input.templateId)
          .eq("organization_id", input.organizationId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const prospect = prospectRes.data;
  if (!prospect) {
    return {
      ok: false,
      statusCode: 404,
      error: "Prospect was not found in the active business unit.",
    };
  }

  let findings: Array<Record<string, unknown>> = [];
  if (reportRes.data?.id) {
    const { data: findingRows } = await input.supabase
      .from("prospect_research_findings")
      .select("finding_text, evidence_type, confidence, source_url, source_reference")
      .eq("report_id", reportRes.data.id)
      .eq("organization_id", input.organizationId)
      .limit(15);
    findings = findingRows ?? [];
  }

  // Retrieve relevant approved knowledge (pgvector if configured, keyword fallback otherwise)
  const knowledgeSnippets: Array<{ id: string; title: string; source: string | null; content: string }> = [];
  const querySeed = `${input.businessUnit.name} ${input.channel} ${prospect.industry ?? ""} ${prospect.business_name}`;

  if (aiStatus.embeddingConfigured) {
    try {
      const emb = await generateEmbeddings([querySeed], {
        expectedDimensions: aiStatus.embeddingDimensions,
        modelOverride: aiStatus.embeddingModel ?? undefined,
      });
      const { data: matches } = await input.supabase.rpc("match_knowledge_chunks", {
        p_organization_id: input.organizationId,
        p_query_embedding: JSON.stringify(emb.embeddings[0]),
        p_business_unit_id: input.businessUnit.id,
        p_match_threshold: 0.2,
        p_match_count: 5,
      });
      for (const m of (matches ?? []) as Array<{
        document_id: string;
        document_title: string;
        source: string | null;
        content: string;
      }>) {
        knowledgeSnippets.push({
          id: m.document_id,
          title: m.document_title,
          source: m.source,
          content: m.content.slice(0, 1200),
        });
      }
    } catch {
      // Fallback below
    }
  }

  if (knowledgeSnippets.length === 0) {
    const { data: docs } = await input.supabase
      .from("knowledge_documents")
      .select("id, title, source, content")
      .eq("organization_id", input.organizationId)
      .eq("status", "approved")
      .or(`visibility.eq.organization,and(visibility.eq.business_unit,business_unit_id.eq.${input.businessUnit.id})`)
      .limit(5);
    for (const d of docs ?? []) {
      knowledgeSnippets.push({
        id: d.id,
        title: d.title,
        source: d.source,
        content: d.content.slice(0, 1200),
      });
    }
  }

  const serviceById = new Map(
    (servicesRes.data ?? []).map((s) => [s.id, s]),
  );
  const recommendedServices = (recommendationsRes.data ?? []).map((r) => ({
    ...r,
    service: r.recommended_service_id
      ? serviceById.get(r.recommended_service_id) ?? null
      : null,
  }));

  const apiKey = process.env.AI_PROVIDER_API_KEY!.trim();
  const baseUrl = process.env.AI_PROVIDER_BASE_URL!.trim();
  const model = process.env.AI_PROVIDER_MODEL!.trim();

  const systemPrompt = [
    "You are an EMRALD CAS B2B Sales Outreach Drafter.",
    "Return strictly valid JSON with keys:",
    "subject (string|null), body (string), cta (string|null), voiceScript (object|null), usedFacts (string[]), usedResearchEvidence (string[]), usedKnowledgeTitles (string[]), evidenceCaveats (string[]).",
    CHANNEL_GUIDELINES[input.channel],
    "CRITICAL TRUTHFULNESS & COMPLIANCE RULES:",
    "1. NEVER invent facts, metrics, reviews, or problems about the prospect.",
    "2. NEVER claim a prospect has a specific problem unless directly supported by prospect data or verified research findings; phrase unverified possibilities gently as questions.",
    "3. Do NOT fabricate urgency, fake discounts, or guaranteed revenue claims.",
    "4. Respect the requested tone, CTA, and transformation mode.",
  ].join("\n");

  const userPayload = {
    mode: input.mode,
    channel: input.channel,
    linkedinSubtype: input.linkedinSubtype ?? null,
    tone: input.tone,
    requestedCta: input.customCta || null,
    customInstructions: input.customInstructions || null,
    existingDraft:
      input.existingBody || input.existingSubject
        ? { subject: input.existingSubject ?? null, body: input.existingBody ?? null }
        : null,
    selectedTemplate: templateRes.data ?? null,
    businessUnit: {
      ...input.businessUnit,
      focusTopics: resolveBusinessUnitFocusTopics(
        input.businessUnit.slug || input.businessUnit.name,
      ),
    },
    prospect,
    primaryContact: contactRes.data ?? null,
    researchReport: reportRes.data ?? null,
    researchFindings: findings,
    recommendedServices,
    activeServiceCatalogue: servicesRes.data ?? [],
    approvedPlaybooks: playbooksRes.data ?? [],
    approvedKnowledge: knowledgeSnippets,
    previousOutreachHistory: historyRes.data ?? [],
  };

  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: input.mode === "alternative_version" ? 0.5 : 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: JSON.stringify(userPayload) },
        ],
      }),
      signal: AbortSignal.timeout(45_000),
      cache: "no-store",
    });

    if (!response.ok) {
      return {
        ok: false,
        statusCode: 502,
        error: `AI provider returned HTTP ${response.status}.`,
      };
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const rawContent = payload.choices?.[0]?.message?.content;
    if (typeof rawContent !== "string" || !rawContent.trim()) {
      return {
        ok: false,
        statusCode: 502,
        error: "AI provider returned empty outreach content.",
      };
    }

    const parsed = generatedAiDraftSchema.safeParse(JSON.parse(rawContent));
    if (!parsed.success) {
      return {
        ok: false,
        statusCode: 502,
        error: "AI provider returned malformed outreach JSON.",
      };
    }

    const inputTokens = payload.usage?.prompt_tokens ?? 0;
    const outputTokens = payload.usage?.completion_tokens ?? 0;
    const estimatedCostUsd = Number(
      ((inputTokens / 1_000_000) * 0.5 + (outputTokens / 1_000_000) * 1.5).toFixed(6),
    );

    await input.supabase.from("ai_usage_logs").insert({
      organization_id: input.organizationId,
      business_unit_id: input.businessUnit.id,
      user_id: input.userId,
      operation: "chat_completion",
      provider: "openai-compatible",
      model,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      total_tokens: inputTokens + outputTokens,
      estimated_cost_usd: estimatedCostUsd,
      metadata: {
        feature: "outreach_generation",
        channel: input.channel,
        mode: input.mode,
        prospectId: input.prospectId,
      },
    });

    return {
      ok: true,
      draft: parsed.data,
      provider: "openai-compatible",
      model,
      personalizationContext: {
        prospectId: prospect.id,
        contactId: contactRes.data?.id ?? null,
        researchReportId: reportRes.data?.id ?? null,
        knowledgeIds: knowledgeSnippets.map((k) => k.id),
        usedFacts: parsed.data.usedFacts,
        usedResearchEvidence: parsed.data.usedResearchEvidence,
        usedKnowledgeTitles: parsed.data.usedKnowledgeTitles,
        evidenceCaveats: parsed.data.evidenceCaveats,
      },
      usage: { inputTokens, outputTokens, estimatedCostUsd },
    };
  } catch (error) {
    return {
      ok: false,
      statusCode: 502,
      error:
        error instanceof Error
          ? error.message
          : "AI message generation failed.",
    };
  }
}
