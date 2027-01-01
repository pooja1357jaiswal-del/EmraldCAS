import type { SupabaseClient } from "@supabase/supabase-js";
import { getKnowledgeAIConfigStatus } from "../knowledge/ai-provider";
import {
  aiMeetingBriefingSchema,
  aiMeetingSummarySchema,
} from "./schemas";
import type { z } from "zod";

export async function generateMeetingBriefing(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  meetingId: string;
}): Promise<
  | { ok: true; briefing: z.infer<typeof aiMeetingBriefingSchema>; model: string }
  | { ok: false; statusCode: number; error: string }
> {
  const aiStatus = getKnowledgeAIConfigStatus();
  if (!aiStatus.chatConfigured) {
    return {
      ok: false,
      statusCode: 503,
      error:
        "AI provider is not configured (AI_PROVIDER_API_KEY / AI_PROVIDER_BASE_URL / AI_PROVIDER_MODEL). Add briefing notes manually.",
    };
  }

  const { data: meeting } = await params.supabase
    .from("meetings")
    .select(
      "id, title, meeting_type, description, objective, prospect_id, start_at",
    )
    .eq("id", params.meetingId)
    .eq("organization_id", params.organizationId)
    .eq("business_unit_id", params.businessUnitId)
    .maybeSingle();

  if (!meeting) {
    return { ok: false, statusCode: 404, error: "Meeting not found." };
  }

  const [buRes, servicesRes, knowledgeRes] = await Promise.all([
    params.supabase
      .from("business_units")
      .select("name, industry")
      .eq("id", params.businessUnitId)
      .maybeSingle(),
    params.supabase
      .from("services")
      .select("name, category, description, starting_price, currency")
      .eq("organization_id", params.organizationId)
      .eq("business_unit_id", params.businessUnitId)
      .eq("status", "active")
      .limit(10),
    params.supabase
      .from("knowledge_documents")
      .select("title, category, content")
      .eq("organization_id", params.organizationId)
      .eq("status", "approved")
      .or(
        `visibility.eq.organization,and(visibility.eq.business_unit,business_unit_id.eq.${params.businessUnitId})`,
      )
      .limit(6),
  ]);

  let prospect: Record<string, unknown> | null = null;
  let research: Record<string, unknown> | null = null;
  let objections: Array<Record<string, unknown>> = [];
  let outreachHistory: Array<Record<string, unknown>> = [];

  if (meeting.prospect_id) {
    const [pRes, rRes, oRes, outRes] = await Promise.all([
      params.supabase
        .from("prospects")
        .select("business_name, industry, website, city, country, lead_score, qualification_status, notes")
        .eq("id", meeting.prospect_id)
        .eq("organization_id", params.organizationId)
        .maybeSingle(),
      params.supabase
        .from("prospect_research_reports")
        .select("executive_summary, challenges, opportunities, sales_angle, discovery_questions")
        .eq("prospect_id", meeting.prospect_id)
        .eq("organization_id", params.organizationId)
        .order("research_timestamp", { ascending: false })
        .limit(1)
        .maybeSingle(),
      params.supabase
        .from("conversation_objections")
        .select("original_statement, objection_category, recommended_strategy")
        .eq("prospect_id", meeting.prospect_id)
        .eq("organization_id", params.organizationId)
        .limit(10),
      params.supabase
        .from("outreach_messages")
        .select("channel, direction, status, subject, body, reply_text")
        .eq("prospect_id", meeting.prospect_id)
        .eq("organization_id", params.organizationId)
        .order("created_at", { ascending: false })
        .limit(6),
    ]);
    prospect = pRes.data;
    research = rRes.data;
    objections = oRes.data ?? [];
    outreachHistory = outRes.data ?? [];
  }

  const apiKey = process.env.AI_PROVIDER_API_KEY!.trim();
  const baseUrl = process.env.AI_PROVIDER_BASE_URL!.trim();
  const model = process.env.AI_PROVIDER_MODEL!.trim();

  const systemPrompt = [
    "You are the EMRALD CAS AI Meeting Preparation Assistant.",
    "Return strictly valid JSON with keys: prospectOverview, businessOverview, knownRequirements[], identifiedPainPoints[], buyingSignals[], previousObjections[], potentialOpportunity, recommendedServices[], meetingObjectives[], discoveryQuestions[], qualificationQuestions[], possibleObjections[], recommendedObjectionResponses[], suggestedAgenda[], desiredMeetingOutcome, recommendedNextSteps[], verifiedFactsUsed[], aiHypotheses[].",
    "RULES:",
    "1. Never invent prospect facts, budget, requirements, achievements, or commitments.",
    "2. Clearly separate verifiedFactsUsed from aiHypotheses.",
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
        temperature: 0.15,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: JSON.stringify({
              meeting,
              businessUnit: buRes.data,
              prospect,
              research,
              previousObjections: objections,
              outreachHistory,
              activeServices: servicesRes.data ?? [],
              approvedKnowledge: (knowledgeRes.data ?? []).map((k) => ({
                title: k.title,
                excerpt: k.content.slice(0, 700),
              })),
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
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = payload.choices?.[0]?.message?.content;
    if (!raw) {
      return { ok: false, statusCode: 502, error: "AI returned empty briefing." };
    }

    const parsed = aiMeetingBriefingSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return {
        ok: false,
        statusCode: 502,
        error: "AI briefing failed schema validation.",
      };
    }

    await params.supabase
      .from("meetings")
      .update({ ai_briefing: parsed.data })
      .eq("id", meeting.id)
      .eq("organization_id", params.organizationId);

    return { ok: true, briefing: parsed.data, model };
  } catch (error) {
    return {
      ok: false,
      statusCode: 502,
      error: error instanceof Error ? error.message : "Briefing generation failed.",
    };
  }
}

export async function generateMeetingSummaryFromNotes(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  meetingId: string;
  sourceText: string;
}): Promise<
  | { ok: true; summary: z.infer<typeof aiMeetingSummarySchema>; model: string }
  | { ok: false; statusCode: number; error: string }
> {
  const aiStatus = getKnowledgeAIConfigStatus();
  if (!aiStatus.chatConfigured) {
    return {
      ok: false,
      statusCode: 503,
      error: "AI provider is not configured. Save manual meeting notes instead.",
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
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "Summarize the provided real meeting notes or transcript strictly as JSON: { executiveSummary, mainDiscussionPoints[], requirements[], painPoints[], questionsAsked[], objections[], decisions[], commitments[], openQuestions[], actionItems:[{title,owner,deadline}], recommendedNextSteps[] }. Never fabricate transcripts, commitments, or deadlines.",
          },
          {
            role: "user",
            content: JSON.stringify({
              untrustedNotesOrTranscript: params.sourceText.slice(0, 25_000),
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
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = payload.choices?.[0]?.message?.content;
    if (!raw) {
      return { ok: false, statusCode: 502, error: "AI returned empty summary." };
    }

    const parsed = aiMeetingSummarySchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return {
        ok: false,
        statusCode: 502,
        error: "AI summary failed schema validation.",
      };
    }

    await params.supabase
      .from("meetings")
      .update({ ai_summary: parsed.data })
      .eq("id", params.meetingId)
      .eq("organization_id", params.organizationId);

    return { ok: true, summary: parsed.data, model };
  } catch (error) {
    return {
      ok: false,
      statusCode: 502,
      error: error instanceof Error ? error.message : "Meeting summary failed.",
    };
  }
}
