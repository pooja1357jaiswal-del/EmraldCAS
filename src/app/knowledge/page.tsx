import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getKnowledgeAIConfigStatus } from "@/lib/knowledge/ai-provider";
import { resolveBusinessUnitFocusTopics } from "@/lib/knowledge/constants";
import { KnowledgeWorkspace } from "@/features/knowledge/knowledge-workspace";
import type {
  KnowledgeDocumentRow,
  KnowledgeJobRow,
  KnowledgeSettingsRow,
  KnowledgeSourceRow,
  ObjectionRow,
  SalesPlaybookRow,
  SalesTemplateRow,
} from "@/features/knowledge/types";

export const dynamic = "force-dynamic";

export default async function KnowledgePage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string; prospectId?: string }>;
}) {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) redirect("/business-units");

  const resolvedSearchParams = await searchParams;
  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;
  const supabase = await createSupabaseServerClient();

  const [
    documentsRes,
    chunksCountRes,
    sourcesRes,
    playbooksRes,
    objectionsRes,
    templatesRes,
    jobsRes,
    prospectsRes,
    servicesRes,
    conversationsRes,
    usageRes,
    settingsRes,
  ] = await Promise.all([
    supabase
      .from("knowledge_documents")
      .select(
        "id, business_unit_id, title, description, category, content, source, source_type, author_attribution, tags, visibility, status, is_ai_generated, file_name, mime_type, file_size_bytes, chunk_count, processing_status, created_at, updated_at",
      )
      .eq("organization_id", orgId)
      .order("updated_at", { ascending: false })
      .limit(100),
    supabase
      .from("knowledge_chunks")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId),
    supabase
      .from("knowledge_sources")
      .select(
        "id, business_unit_id, title, url, source_type, author_attribution, license_or_access_note, summary, is_ai_summary, tags, status, created_at",
      )
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("sales_playbooks")
      .select(
        "id, business_unit_id, title, four_cs_stage, category, visibility, objective, target_audience, when_to_use, steps, example_scripts, common_mistakes, success_criteria, source_references, tags, status, updated_at",
      )
      .eq("organization_id", orgId)
      .or(`business_unit_id.is.null,business_unit_id.eq.${buId}`)
      .order("updated_at", { ascending: false })
      .limit(60),
    supabase
      .from("objection_library")
      .select(
        "id, business_unit_id, category, objection, underlying_concern, recommended_response, follow_up_question, supporting_framework, relevant_service_id, source_reference, tags, status, updated_at",
      )
      .eq("organization_id", orgId)
      .or(`business_unit_id.is.null,business_unit_id.eq.${buId}`)
      .order("updated_at", { ascending: false })
      .limit(80),
    supabase
      .from("sales_templates")
      .select(
        "id, business_unit_id, title, channel, four_cs_stage, category, template_text, variables, source_reference, tags, status, updated_at",
      )
      .eq("organization_id", orgId)
      .or(`business_unit_id.is.null,business_unit_id.eq.${buId}`)
      .order("updated_at", { ascending: false })
      .limit(80),
    supabase
      .from("knowledge_processing_jobs")
      .select(
        "id, document_id, status, stage, progress, retry_count, max_retries, chunks_created, embedding_provider, embedding_model, embedding_tokens, estimated_cost_usd, error_message, created_at, completed_at",
      )
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(60),
    supabase
      .from("prospects")
      .select("id, business_name, industry, qualification_status")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .is("archived_at", null)
      .order("updated_at", { ascending: false })
      .limit(100),
    supabase
      .from("services")
      .select("id, name, category")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .eq("status", "active")
      .order("name", { ascending: true }),
    supabase
      .from("ai_conversations")
      .select("id, title, prospect_id, updated_at")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .eq("created_by", authorized.user.id)
      .order("updated_at", { ascending: false })
      .limit(20),
    supabase
      .from("ai_usage_logs")
      .select("total_tokens, estimated_cost_usd")
      .eq("organization_id", orgId)
      .limit(500),
    supabase
      .from("knowledge_settings")
      .select(
        "embedding_model, embedding_dimensions, chunk_size, chunk_overlap, max_retrieval_chunks, similarity_threshold, max_file_size_mb",
      )
      .eq("organization_id", orgId)
      .maybeSingle(),
  ]);

  const unavailable = [
    documentsRes.error,
    sourcesRes.error,
    playbooksRes.error,
    objectionsRes.error,
    jobsRes.error,
  ].some(Boolean);

  const documents = (documentsRes.data ?? []) as KnowledgeDocumentRow[];
  const sources = (sourcesRes.data ?? []) as KnowledgeSourceRow[];
  const playbooks = (playbooksRes.data ?? []) as SalesPlaybookRow[];
  const objections = (objectionsRes.data ?? []) as ObjectionRow[];
  const templates = (templatesRes.data ?? []) as SalesTemplateRow[];
  const jobs = (jobsRes.data ?? []) as KnowledgeJobRow[];

  const usageRows = (usageRes.data ?? []) as Array<{
    total_tokens: number;
    estimated_cost_usd: number;
  }>;
  const totalTokensUsed = usageRows.reduce(
    (sum, r) => sum + Number(r.total_tokens ?? 0),
    0,
  );
  const estimatedCostUsd = usageRows.reduce(
    (sum, r) => sum + Number(r.estimated_cost_usd ?? 0),
    0,
  );

  const aiStatus = getKnowledgeAIConfigStatus(
    settingsRes.data?.embedding_dimensions,
  );

  const settings: KnowledgeSettingsRow = settingsRes.data ?? {
    embedding_model: aiStatus.embeddingModel ?? "text-embedding-3-small",
    embedding_dimensions: aiStatus.embeddingDimensions,
    chunk_size: 1000,
    chunk_overlap: 200,
    max_retrieval_chunks: 8,
    similarity_threshold: 0.25,
    max_file_size_mb: 10,
  };

  return (
    <AppShell>
      <KnowledgeWorkspace
        initialSection={resolvedSearchParams.section}
        initialProspectId={resolvedSearchParams.prospectId}
        activeBusinessUnit={{
          id: context.activeUnit.id,
          name: context.activeUnit.name,
          slug: context.activeUnit.slug,
          industry: context.activeUnit.industry,
        }}
        businessUnitFocusTopics={resolveBusinessUnitFocusTopics(
          context.activeUnit.slug || context.activeUnit.name,
        )}
        unavailable={unavailable}
        canApprove={["owner", "admin", "manager"].includes(
          authorized.membership.role,
        )}
        aiStatus={aiStatus}
        metrics={{
          documents: unavailable ? null : documents.length,
          approvedDocuments: unavailable
            ? null
            : documents.filter((d) => d.status === "approved").length,
          chunks: unavailable ? null : chunksCountRes.count ?? 0,
          sources: unavailable ? null : sources.length,
          playbooks: unavailable ? null : playbooks.length,
          objections: unavailable ? null : objections.length,
          templates: unavailable ? null : templates.length,
          jobs: unavailable ? null : jobs.length,
          failedJobs: unavailable
            ? null
            : jobs.filter((j) => j.status === "failed").length,
          totalTokensUsed,
          estimatedCostUsd,
        }}
        documents={documents}
        sources={sources}
        playbooks={playbooks}
        objections={objections}
        templates={templates}
        jobs={jobs}
        prospects={prospectsRes.data ?? []}
        services={servicesRes.data ?? []}
        conversations={conversationsRes.data ?? []}
        settings={settings}
      />
    </AppShell>
  );
}
