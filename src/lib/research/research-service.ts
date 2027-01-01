import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { aiResearchReportSchema } from "./schemas";
import { ConfiguredAIResearchProvider } from "./providers/configured-provider";
import { fetchPublicWebsite } from "./website";
import { calculateLeadScore } from "./scoring";

export type ResearchExecutionResult =
  | { ok: true; reportId: string; score: number }
  | { ok: false; error: string };

export async function executeProspectResearch(input: {
  organizationId: string;
  businessUnitId: string;
  prospectId: string;
  userId: string;
  jobId: string;
}): Promise<ResearchExecutionResult> {
  const supabase = await createSupabaseServerClient();
  await supabase
    .from("prospect_research_jobs")
    .update({ status: "running", progress: 10, started_at: new Date().toISOString() })
    .eq("id", input.jobId)
    .eq("organization_id", input.organizationId)
    .eq("business_unit_id", input.businessUnitId);

  const apiKey = process.env.AI_PROVIDER_API_KEY?.trim();
  const baseUrl = process.env.AI_PROVIDER_BASE_URL?.trim();
  const model = process.env.AI_PROVIDER_MODEL?.trim();

  if (!apiKey || !baseUrl || !model) {
    const message =
      "AI research is not configured. Set AI_PROVIDER_API_KEY, AI_PROVIDER_BASE_URL, and AI_PROVIDER_MODEL server-side.";
    await supabase
      .from("prospect_research_jobs")
      .update({ status: "failed", progress: 100, error_message: message })
      .eq("id", input.jobId);
    return { ok: false, error: message };
  }

  const { data: prospect, error: prospectError } = await supabase
    .from("prospects")
    .select("id,business_name,website,industry,business_type,description,location,city,state,country,phone,email,google_maps_url,linkedin_url,instagram_url,facebook_url,source,source_url,verification_status,lead_score,notes")
    .eq("id", input.prospectId)
    .eq("organization_id", input.organizationId)
    .eq("business_unit_id", input.businessUnitId)
    .is("archived_at", null)
    .maybeSingle();

  if (prospectError || !prospect) {
    const message = "Prospect could not be loaded for research.";
    await supabase
      .from("prospect_research_jobs")
      .update({ status: "failed", progress: 100, error_message: message })
      .eq("id", input.jobId);
    return { ok: false, error: message };
  }

  let websiteText: string | null = null;
  let websiteError: string | null = null;
  if (prospect.website) {
    const fetched = await fetchPublicWebsite(prospect.website);
    if (fetched.ok) websiteText = fetched.text.slice(0, 20_000);
    else websiteError = fetched.error;
  }

  await supabase
    .from("prospect_research_jobs")
    .update({ progress: 35 })
    .eq("id", input.jobId);

  const provider = new ConfiguredAIResearchProvider(apiKey, model, baseUrl);

  let report;
  try {
    report = await provider.research({
      prospect,
      websiteText,
      sourceReferences: [
        {
          type: "prospect",
          url: prospect.website,
          reference: `prospect:${prospect.id}`,
        },
        {
          type: "website",
          url: prospect.website,
          reference: websiteError
            ? `website_unavailable:${websiteError}`
            : "public website content",
        },
      ],
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "AI research provider request failed.";
    await supabase
      .from("prospect_research_jobs")
      .update({ status: "failed", progress: 100, error_message: message })
      .eq("id", input.jobId);
    return { ok: false, error: message };
  }

  const parsed = aiResearchReportSchema.safeParse(report);
  if (!parsed.success) {
    const message = "AI provider returned invalid research data.";
    await supabase
      .from("prospect_research_jobs")
      .update({ status: "failed", progress: 100, error_message: message })
      .eq("id", input.jobId);
    return { ok: false, error: message };
  }

  const contactChannels =
    Number(Boolean(prospect.phone)) +
    Number(Boolean(prospect.email)) +
    Number(Boolean(prospect.linkedin_url));
  const populatedFields = [
    prospect.business_name,
    prospect.website,
    prospect.industry,
    prospect.city,
    prospect.state,
    prospect.country,
    prospect.phone,
    prospect.email,
  ].filter(Boolean).length;

  const growthSignalCount =
    Object.values(parsed.data.digitalPresence).filter(
      (value) => typeof value === "string" && value.trim().length > 0,
    ).length;

  const { data: services } = await supabase
    .from("services")
    .select("id,name,category,target_customer,description")
    .eq("organization_id", input.organizationId)
    .eq("business_unit_id", input.businessUnitId)
    .eq("status", "active");

  const relevantServices = (services ?? []).filter((service) => {
    const haystack =
      `${service.name} ${service.category ?? ""} ${service.target_customer ?? ""} ${service.description ?? ""}`.toLowerCase();
    const opportunityText =
      [...parsed.data.opportunities, ...parsed.data.challenges]
        .join(" ")
        .toLowerCase();
    return opportunityText
      .split(/\W+/)
      .some((word) => word.length > 4 && haystack.includes(word));
  });

  const score = calculateLeadScore({
    websitePresent: Boolean(prospect.website),
    websiteHasUsabilitySignal:
      typeof parsed.data.digitalPresence.websiteUsability === "string",
    serviceMatches: relevantServices.length,
    populatedFieldCount: populatedFields,
    growthSignalCount,
    contactChannelCount: contactChannels,
    businessUnitEvidenceCount:
      relevantServices.length > 0 ? relevantServices.length : 0,
  });

  await supabase
    .from("prospect_research_jobs")
    .update({ progress: 70 })
    .eq("id", input.jobId);

  const { data: reportRow, error: reportError } = await supabase
    .from("prospect_research_reports")
    .insert({
      organization_id: input.organizationId,
      business_unit_id: input.businessUnitId,
      prospect_id: input.prospectId,
      job_id: input.jobId,
      executive_summary: parsed.data.executiveSummary,
      business_profile: parsed.data.businessProfile,
      digital_presence: parsed.data.digitalPresence,
      challenges: parsed.data.challenges,
      opportunities: parsed.data.opportunities,
      missing_information: parsed.data.missingInformation,
      sales_angle: parsed.data.salesAngle ?? null,
      discovery_questions: parsed.data.discoveryQuestions,
      research_confidence: parsed.data.researchConfidence,
      provider: "openai-compatible",
      model,
    })
    .select("id")
    .single();

  if (reportError || !reportRow) {
    const message = "AI research completed but the report could not be stored.";
    await supabase
      .from("prospect_research_jobs")
      .update({ status: "failed", progress: 100, error_message: message })
      .eq("id", input.jobId);
    return { ok: false, error: message };
  }

  const findings = [
    ...parsed.data.verifiedFacts.map((finding) => ({
      organization_id: input.organizationId,
      business_unit_id: input.businessUnitId,
      prospect_id: input.prospectId,
      report_id: reportRow.id,
      finding_text: finding.findingText,
      evidence_type: "verified",
      confidence: "medium",
      source_url: finding.sourceUrl ?? null,
      source_reference: finding.sourceReference ?? null,
      evidence_date: finding.evidenceDate ?? null,
    })),
    ...parsed.data.hypotheses.map((finding) => ({
      organization_id: input.organizationId,
      business_unit_id: input.businessUnitId,
      prospect_id: input.prospectId,
      report_id: reportRow.id,
      finding_text: finding.findingText,
      evidence_type: "hypothesis",
      confidence: finding.confidence,
      source_url: finding.sourceUrl ?? null,
      source_reference: finding.sourceReference ?? null,
      evidence_date: null,
    })),
  ];

  if (findings.length > 0) {
    await supabase.from("prospect_research_findings").insert(findings);
  }

  await supabase.from("prospect_scores").insert({
    organization_id: input.organizationId,
    business_unit_id: input.businessUnitId,
    prospect_id: input.prospectId,
    report_id: reportRow.id,
    score: score.score,
    priority: score.priority,
    factors: score.factors,
    algorithm_version: "lead-score-v1",
    calculated_by: input.userId,
  });

  for (const service of relevantServices.slice(0, 3)) {
    await supabase.from("prospect_service_recommendations").insert({
      organization_id: input.organizationId,
      business_unit_id: input.businessUnitId,
      prospect_id: input.prospectId,
      report_id: reportRow.id,
      recommended_business_unit_id: input.businessUnitId,
      recommended_service_id: service.id,
      is_primary: relevantServices[0]?.id === service.id,
      reason: "The available service catalogue matches evidence from the prospect profile or public website.",
      supporting_evidence: parsed.data.opportunities.slice(0, 5),
      confidence: parsed.data.researchConfidence,
      sales_angle: parsed.data.salesAngle ?? null,
      status: "pending",
    });
  }

  await supabase
    .from("prospect_research_jobs")
    .update({
      status: "completed",
      progress: 100,
      provider: "openai-compatible",
      model,
      completed_at: new Date().toISOString(),
    })
    .eq("id", input.jobId);

  return { ok: true, reportId: reportRow.id, score: score.score };
}
