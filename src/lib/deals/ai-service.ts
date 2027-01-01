import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { getKnowledgeAIConfigStatus } from "../knowledge/ai-provider";
import {
  aiDealIntelligenceSchema,
  aiNegotiationStrategySchema,
  aiProposalContentSchema,
} from "./schemas";

async function callStructuredAi<T extends z.ZodTypeAny>(params: {
  systemPrompt: string;
  userPayload: Record<string, unknown>;
  schema: T;
}): Promise<
  | { ok: true; data: z.infer<T>; model: string }
  | { ok: false; statusCode: number; error: string }
> {
  const aiStatus = getKnowledgeAIConfigStatus();
  if (!aiStatus.chatConfigured) {
    return {
      ok: false,
      statusCode: 503,
      error:
        "AI provider is not configured (AI_PROVIDER_API_KEY / AI_PROVIDER_BASE_URL / AI_PROVIDER_MODEL).",
    };
  }

  const apiKey = process.env.AI_PROVIDER_API_KEY!.trim();
  const baseUrl = process.env.AI_PROVIDER_BASE_URL!.trim();
  const model = process.env.AI_PROVIDER_MODEL!.trim();

  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.15,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: params.systemPrompt },
          { role: "user", content: JSON.stringify(params.userPayload) },
        ],
      }),
      signal: AbortSignal.timeout(45_000),
      cache: "no-store",
    });

    if (!res.ok) {
      return {
        ok: false,
        statusCode: 502,
        error: `AI provider returned HTTP ${res.status}.`,
      };
    }

    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = payload.choices?.[0]?.message?.content;
    if (!raw) {
      return { ok: false, statusCode: 502, error: "AI returned empty response." };
    }

    const parsed = params.schema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return {
        ok: false,
        statusCode: 502,
        error: "AI response failed schema validation.",
      };
    }
    return { ok: true, data: parsed.data, model };
  } catch (error) {
    return {
      ok: false,
      statusCode: 502,
      error: error instanceof Error ? error.message : "AI request failed.",
    };
  }
}

export async function generateProposalDraftContent(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  dealId: string;
  selectedServiceNames: string[];
}) {
  const { data: deal } = await params.supabase
    .from("deals")
    .select("id, title, prospect_id, estimated_value, currency, budget_info, decision_maker_info, notes")
    .eq("id", params.dealId)
    .eq("organization_id", params.organizationId)
    .maybeSingle();

  if (!deal) {
    return { ok: false as const, statusCode: 404, error: "Deal not found." };
  }

  const [buRes, prospectRes, researchRes, kbRes] = await Promise.all([
    params.supabase
      .from("business_units")
      .select("name, industry")
      .eq("id", params.businessUnitId)
      .maybeSingle(),
    params.supabase
      .from("prospects")
      .select("business_name, industry, city, country, website, notes")
      .eq("id", deal.prospect_id)
      .eq("organization_id", params.organizationId)
      .maybeSingle(),
    params.supabase
      .from("prospect_research_reports")
      .select("executive_summary, challenges, opportunities")
      .eq("prospect_id", deal.prospect_id)
      .eq("organization_id", params.organizationId)
      .order("research_timestamp", { ascending: false })
      .limit(1)
      .maybeSingle(),
    params.supabase
      .from("knowledge_documents")
      .select("title, content")
      .eq("organization_id", params.organizationId)
      .eq("status", "approved")
      .or(
        `visibility.eq.organization,and(visibility.eq.business_unit,business_unit_id.eq.${params.businessUnitId})`,
      )
      .limit(4),
  ]);

  return callStructuredAi({
    systemPrompt: [
      "You are the EMRALD CAS Proposal Drafting Assistant.",
      "Return strictly valid JSON with keys: executiveSummary, understandingRequirements, currentChallenges, proposedSolution, scopeOfWork, deliverables[], implementationApproach, timelineMilestones[], assumptionsAndExclusions[], clientResponsibilities[], expectedOutcomes[], nextSteps[], missingInformationToConfirm[].",
      "RULES:",
      "1. Never invent client facts, case studies, prices, or guaranteed revenue.",
      "2. List any missing details inside missingInformationToConfirm for human review.",
    ].join("\n"),
    userPayload: {
      deal,
      businessUnit: buRes.data,
      prospect: prospectRes.data,
      research: researchRes.data,
      selectedServices: params.selectedServiceNames,
      approvedKnowledge: (kbRes.data ?? []).map((k) => ({
        title: k.title,
        excerpt: k.content.slice(0, 600),
      })),
    },
    schema: aiProposalContentSchema,
  });
}

export async function generateDealIntelligence(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  dealId: string;
}) {
  const { data: deal } = await params.supabase
    .from("deals")
    .select(
      "id, title, prospect_id, estimated_value, currency, probability, expected_close_date, budget_info, decision_maker_info, competitors, next_action, status, created_at",
    )
    .eq("id", params.dealId)
    .eq("organization_id", params.organizationId)
    .maybeSingle();

  if (!deal) {
    return { ok: false as const, statusCode: 404, error: "Deal not found." };
  }

  const [proposalsRes, negRes, meetingsRes] = await Promise.all([
    params.supabase
      .from("proposals")
      .select("title, status, grand_total, currency")
      .eq("deal_id", deal.id)
      .eq("organization_id", params.organizationId),
    params.supabase
      .from("negotiation_records")
      .select("topic, prospect_objection, proposed_discount_percent, outcome")
      .eq("deal_id", deal.id)
      .eq("organization_id", params.organizationId),
    params.supabase
      .from("meetings")
      .select("title, status, outcome, start_at")
      .eq("prospect_id", deal.prospect_id)
      .eq("organization_id", params.organizationId)
      .limit(10),
  ]);

  const result = await callStructuredAi({
    systemPrompt: [
      "You are the EMRALD CAS AI Deal Intelligence Analyst.",
      "Return strictly valid JSON: { dealHealth: 'strong'|'healthy'|'at_risk'|'stalled', estimatedWinProbability: number(0-100), mainRisks[], buyingSignals[], missingInformation[], recommendedNextAction, suggestedClosingStrategy, reasoning }.",
      "Treat estimatedWinProbability strictly as an estimate and never invent missing facts.",
    ].join("\n"),
    userPayload: {
      deal,
      proposals: proposalsRes.data ?? [],
      negotiations: negRes.data ?? [],
      meetings: meetingsRes.data ?? [],
    },
    schema: aiDealIntelligenceSchema,
  });

  if (result.ok) {
    await params.supabase
      .from("deals")
      .update({
        ai_intelligence: {
          ...result.data,
          model: result.model,
          generatedAt: new Date().toISOString(),
          isEstimate: true,
        },
      })
      .eq("id", deal.id)
      .eq("organization_id", params.organizationId);
  }

  return result;
}

export async function generateNegotiationStrategy(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  topic: string;
  prospectObjection: string;
  dealTitle: string;
}) {
  const { data: kb } = await params.supabase
    .from("knowledge_documents")
    .select("title, content")
    .eq("organization_id", params.organizationId)
    .eq("status", "approved")
    .or(
      `visibility.eq.organization,and(visibility.eq.business_unit,business_unit_id.eq.${params.businessUnitId})`,
    )
    .limit(4);

  return callStructuredAi({
    systemPrompt: [
      "You are the EMRALD CAS Negotiation Assistant.",
      "Return strictly valid JSON: { suggestedStrategy, recommendedResponse, clarifyingQuestion, valueJustification, alternativePackageIdea, nextAction }.",
      "RULES: Do NOT approve discounts or promise guaranteed ROI/results. Never encourage manipulative urgency.",
    ].join("\n"),
    userPayload: {
      dealTitle: params.dealTitle,
      topic: params.topic,
      prospectObjection: params.prospectObjection,
      approvedKnowledge: (kb ?? []).map((k) => ({
        title: k.title,
        excerpt: k.content.slice(0, 500),
      })),
    },
    schema: aiNegotiationStrategySchema,
  });
}
