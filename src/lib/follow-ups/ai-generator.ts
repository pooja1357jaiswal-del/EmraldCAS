import type { SupabaseClient } from "@supabase/supabase-js";
import { getKnowledgeAIConfigStatus } from "../knowledge/ai-provider";
import { resolveBusinessUnitFocusTopics } from "../knowledge/constants";
import type { OutreachChannel } from "../outreach/types";
import {
  generatedFollowUpAiSchema,
  replyClassificationEnum,
} from "./schemas";
import type { FollowUpApproach, ReplyClassification } from "./types";

export async function generateAiFollowUpDraft(params: {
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
  contactId?: string | null;
  channel: OutreachChannel;
  approach: FollowUpApproach;
  objective?: string;
  tone: string;
  mode: "generate" | "regenerate" | "shorten" | "expand" | "change_tone";
  existingSubject?: string;
  existingDraft?: string;
}): Promise<
  | {
      ok: true;
      subject: string | null;
      body: string;
      voiceScript: Record<string, unknown> | null;
      verifiedContextUsed: string[];
      aiHypothesesOrSuggestions: string[];
      evidenceGaps: string[];
      provider: string;
      model: string;
    }
  | { ok: false; statusCode: number; error: string }
> {
  const aiStatus = getKnowledgeAIConfigStatus();
  if (!aiStatus.chatConfigured) {
    return {
      ok: false,
      statusCode: 503,
      error:
        "AI provider is not configured (AI_PROVIDER_API_KEY / AI_PROVIDER_BASE_URL / AI_PROVIDER_MODEL). Write the follow-up message manually or select a template.",
    };
  }

  const [
    prospectRes,
    contactRes,
    reportRes,
    recRes,
    servicesRes,
    outreachHistoryRes,
    meetingsRes,
    knowledgeRes,
    objectionsRes,
  ] = await Promise.all([
    params.supabase
      .from("prospects")
      .select(
        "id, business_name, website, industry, business_type, city, state, country, lead_score, qualification_status, verification_status, notes",
      )
      .eq("id", params.prospectId)
      .eq("organization_id", params.organizationId)
      .eq("business_unit_id", params.businessUnit.id)
      .is("archived_at", null)
      .maybeSingle(),
    params.contactId
      ? params.supabase
          .from("contacts")
          .select("id, full_name, designation, email, phone")
          .eq("id", params.contactId)
          .eq("prospect_id", params.prospectId)
          .eq("organization_id", params.organizationId)
          .maybeSingle()
      : params.supabase
          .from("contacts")
          .select("id, full_name, designation, email, phone")
          .eq("prospect_id", params.prospectId)
          .eq("organization_id", params.organizationId)
          .order("is_primary", { ascending: false })
          .limit(1)
          .maybeSingle(),
    params.supabase
      .from("prospect_research_reports")
      .select(
        "id, executive_summary, challenges, opportunities, sales_angle, discovery_questions, research_confidence",
      )
      .eq("prospect_id", params.prospectId)
      .eq("organization_id", params.organizationId)
      .eq("business_unit_id", params.businessUnit.id)
      .order("research_timestamp", { ascending: false })
      .limit(1)
      .maybeSingle(),
    params.supabase
      .from("prospect_service_recommendations")
      .select("recommended_service_id, reason, sales_angle, status")
      .eq("prospect_id", params.prospectId)
      .eq("organization_id", params.organizationId)
      .eq("business_unit_id", params.businessUnit.id)
      .order("is_primary", { ascending: false })
      .limit(3),
    params.supabase
      .from("services")
      .select("id, name, category, description, pricing_model, starting_price, currency")
      .eq("organization_id", params.organizationId)
      .eq("business_unit_id", params.businessUnit.id)
      .eq("status", "active")
      .limit(10),
    params.supabase
      .from("outreach_messages")
      .select(
        "id, channel, direction, status, subject, body, sent_at, replied_at, reply_text, reply_classification, last_outcome, created_at",
      )
      .eq("prospect_id", params.prospectId)
      .eq("organization_id", params.organizationId)
      .order("created_at", { ascending: false })
      .limit(8),
    params.supabase
      .from("activities")
      .select("activity_type, title, description, outcome, occurred_at")
      .eq("prospect_id", params.prospectId)
      .eq("organization_id", params.organizationId)
      .in("activity_type", ["meeting", "call", "follow_up", "note"])
      .order("occurred_at", { ascending: false })
      .limit(8),
    params.supabase
      .from("knowledge_documents")
      .select("id, title, category, content, source")
      .eq("organization_id", params.organizationId)
      .eq("status", "approved")
      .or(
        `visibility.eq.organization,and(visibility.eq.business_unit,business_unit_id.eq.${params.businessUnit.id})`,
      )
      .limit(5),
    params.supabase
      .from("objection_library")
      .select("category, objection, recommended_response, follow_up_question")
      .eq("organization_id", params.organizationId)
      .eq("status", "approved")
      .or(`business_unit_id.is.null,business_unit_id.eq.${params.businessUnit.id}`)
      .limit(6),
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
    const { data: findingRows } = await params.supabase
      .from("prospect_research_findings")
      .select("finding_text, evidence_type, confidence, source_reference")
      .eq("report_id", reportRes.data.id)
      .eq("organization_id", params.organizationId)
      .limit(12);
    findings = findingRows ?? [];
  }

  const serviceById = new Map(
    (servicesRes.data ?? []).map((s) => [s.id, s]),
  );

  const apiKey = process.env.AI_PROVIDER_API_KEY!.trim();
  const baseUrl = process.env.AI_PROVIDER_BASE_URL!.trim();
  const model = process.env.AI_PROVIDER_MODEL!.trim();

  const systemPrompt = [
    "You are the EMRALD CAS AI Follow-Up Assistant.",
    "Return strictly valid JSON with keys:",
    "subject (string|null), body (string), voiceScript (object|null with openingScript, reasonForCalling, discoveryQuestions[], qualificationQuestions[], objectionResponses[{objection, response}], meetingRequest), verifiedContextUsed (string[]), aiHypothesesOrSuggestions (string[]), evidenceGaps (string[]).",
    "STRICT ANTI-HALLUCINATION RULES:",
    "1. NEVER invent previous conversations, replies, meetings, commitments, or agreements that are not in previousOutreach or meetingAndCallHistory.",
    "2. NEVER invent business achievements, case studies, client results, or prospect problems.",
    "3. Separate verified facts (verifiedContextUsed) from AI hypotheses (aiHypothesesOrSuggestions).",
    "4. If channel is 'email', include a relevant subject; otherwise set subject to null.",
    "5. If channel is 'voice', populate voiceScript with structured talking points and voice-agent guidance.",
  ].join("\n");

  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: JSON.stringify({
              mode: params.mode,
              channel: params.channel,
              approach: params.approach,
              tone: params.tone,
              objective: params.objective || null,
              existingDraft:
                params.existingDraft || params.existingSubject
                  ? {
                      subject: params.existingSubject ?? null,
                      body: params.existingDraft ?? null,
                    }
                  : null,
              businessUnit: {
                ...params.businessUnit,
                focusTopics: resolveBusinessUnitFocusTopics(
                  params.businessUnit.slug || params.businessUnit.name,
                ),
              },
              prospect,
              contact: contactRes.data ?? null,
              researchReport: reportRes.data ?? null,
              researchFindings: findings,
              recommendedServices: (recRes.data ?? []).map((r) => ({
                ...r,
                service: r.recommended_service_id
                  ? serviceById.get(r.recommended_service_id) ?? null
                  : null,
              })),
              previousOutreach: outreachHistoryRes.data ?? [],
              meetingAndCallHistory: meetingsRes.data ?? [],
              approvedKnowledge: (knowledgeRes.data ?? []).map((k) => ({
                title: k.title,
                category: k.category,
                source: k.source,
                excerpt: k.content.slice(0, 900),
              })),
              approvedObjections: objectionsRes.data ?? [],
            }),
          },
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
      choices?: Array<{ message?: { content?: unknown } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const raw = payload.choices?.[0]?.message?.content;
    if (typeof raw !== "string" || !raw.trim()) {
      return {
        ok: false,
        statusCode: 502,
        error: "AI provider returned empty follow-up draft.",
      };
    }

    const parsed = generatedFollowUpAiSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return {
        ok: false,
        statusCode: 502,
        error: "AI provider returned malformed follow-up JSON.",
      };
    }

    const inputTokens = payload.usage?.prompt_tokens ?? 0;
    const outputTokens = payload.usage?.completion_tokens ?? 0;
    await params.supabase.from("ai_usage_logs").insert({
      organization_id: params.organizationId,
      business_unit_id: params.businessUnit.id,
      user_id: params.userId,
      operation: "chat_completion",
      provider: "openai-compatible",
      model,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      total_tokens: inputTokens + outputTokens,
      estimated_cost_usd: Number(
        ((inputTokens / 1_000_000) * 0.5 + (outputTokens / 1_000_000) * 1.5).toFixed(6),
      ),
      metadata: {
        feature: "follow_up_generation",
        channel: params.channel,
        approach: params.approach,
        prospectId: params.prospectId,
      },
    });

    return {
      ok: true,
      subject: params.channel === "email" ? parsed.data.subject : null,
      body: parsed.data.body,
      voiceScript:
        (parsed.data.voiceScript as Record<string, unknown> | null) ?? null,
      verifiedContextUsed: parsed.data.verifiedContextUsed,
      aiHypothesesOrSuggestions: parsed.data.aiHypothesesOrSuggestions,
      evidenceGaps: parsed.data.evidenceGaps,
      provider: "openai-compatible",
      model,
    };
  } catch (error) {
    return {
      ok: false,
      statusCode: 502,
      error:
        error instanceof Error
          ? error.message
          : "AI follow-up generation failed.",
    };
  }
}

export async function classifyReplyWithAi(params: {
  replyText: string;
  businessUnitName: string;
}): Promise<{
  classification: ReplyClassification;
  summary: string;
  classifiedBy: "ai" | "human";
}> {
  const aiStatus = getKnowledgeAIConfigStatus();
  if (!aiStatus.chatConfigured) {
    return {
      classification: "unclear",
      summary: "AI provider not configured; manual review recommended.",
      classifiedBy: "human",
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
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "Classify the genuine prospect reply into exact JSON: { \"classification\": one of ['interested','meeting_requested','wants_pricing','needs_more_info','objection','not_interested','contact_later','wrong_contact','out_of_office','unclear'], \"summary\": string }. Never guess interest if text is ambiguous.",
          },
          {
            role: "user",
            content: JSON.stringify({
              businessUnit: params.businessUnitName,
              replyText: params.replyText.slice(0, 4000),
            }),
          },
        ],
      }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });

    if (!res.ok) {
      return {
        classification: "unclear",
        summary: `AI classification unavailable (HTTP ${res.status}).`,
        classifiedBy: "human",
      };
    }
    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const parsedJson = JSON.parse(payload.choices?.[0]?.message?.content ?? "{}");
    const cls = replyClassificationEnum.safeParse(parsedJson.classification);
    return {
      classification: cls.success ? cls.data : "unclear",
      summary:
        typeof parsedJson.summary === "string" && parsedJson.summary.trim()
          ? parsedJson.summary.trim()
          : params.replyText.slice(0, 180),
      classifiedBy: "ai",
    };
  } catch {
    return {
      classification: "unclear",
      summary: "Reply received; review manually.",
      classifiedBy: "human",
    };
  }
}
