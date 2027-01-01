"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { recordKnowledgeAuditLog } from "@/lib/knowledge/audit";
import {
  INITIAL_OBJECTION_TEMPLATES,
  PHASE_3_EXTERNAL_REFERENCES,
  STARTER_4CS_PLAYBOOKS,
} from "@/lib/knowledge/constants";
import {
  indexDocumentChunks,
  loadOrganizationKnowledgeSettings,
} from "@/lib/knowledge/ingestion-service";
import {
  extractTemplateVariables,
  knowledgeDocumentSchema,
  knowledgeDocumentUpdateSchema,
  knowledgeSettingsSchema,
  knowledgeSourceSchema,
  knowledgeStatusEnum,
  objectionSchema,
  salesPlaybookSchema,
  salesTemplateSchema,
  splitCommaTags,
  splitLines,
} from "@/lib/knowledge/schemas";

export type KnowledgeActionState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string[]>;
};

const WRITE_ROLES: Array<
  "owner" | "admin" | "manager" | "sales" | "researcher"
> = ["owner", "admin", "manager", "sales", "researcher"];
const ADMIN_ROLES: Array<"owner" | "admin" | "manager"> = [
  "owner",
  "admin",
  "manager",
];

function formValues(formData: FormData) {
  const raw = Object.fromEntries(formData.entries());
  return {
    ...raw,
    isAiGenerated: raw.isAiGenerated === "on" || raw.isAiGenerated === "true",
    isAiSummary: raw.isAiSummary === "on" || raw.isAiSummary === "true",
  };
}

export async function createKnowledgeDocumentAction(
  _previousState: KnowledgeActionState,
  formData: FormData,
): Promise<KnowledgeActionState> {
  const parsed = knowledgeDocumentSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      error: parsed.error.issues[0]?.message,
    };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required to create knowledge documents." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return { error: "Select an active business unit first." };
  }

  const supabase = await createSupabaseServerClient();
  const contentHash = createHash("sha256")
    .update(parsed.data.content)
    .digest("hex");

  const { data: existing } = await supabase
    .from("knowledge_documents")
    .select("id")
    .eq("organization_id", authorized.membership.organization_id)
    .eq("content_hash", contentHash)
    .limit(1);

  if ((existing ?? []).length > 0) {
    return { error: "An identical knowledge document already exists." };
  }

  const scopedBuId =
    parsed.data.visibility === "business_unit" ? context.activeUnit.id : null;

  const { data: insertedDoc, error } = await supabase
    .from("knowledge_documents")
    .insert({
      organization_id: authorized.membership.organization_id,
      business_unit_id: scopedBuId,
      title: parsed.data.title,
      description: parsed.data.description || null,
      category: parsed.data.category,
      content: parsed.data.content,
      source: parsed.data.source || null,
      source_type: parsed.data.sourceType,
      author_attribution: parsed.data.authorAttribution || null,
      tags: splitCommaTags(parsed.data.tags),
      visibility: parsed.data.visibility,
      status: parsed.data.status,
      is_ai_generated: parsed.data.isAiGenerated,
      content_hash: contentHash,
      processing_status: "processing",
      created_by: authorized.user.id,
      updated_by: authorized.user.id,
    })
    .select("id")
    .single();

  if (error || !insertedDoc) {
    return { error: "Knowledge document could not be created." };
  }

  // Create processing job and index chunks (+ embeddings if configured)
  const { data: jobRow } = await supabase
    .from("knowledge_processing_jobs")
    .insert({
      organization_id: authorized.membership.organization_id,
      business_unit_id: scopedBuId,
      document_id: insertedDoc.id,
      created_by: authorized.user.id,
      status: "processing",
      stage: "chunking",
      progress: 30,
      started_at: new Date().toISOString(),
    })
    .select("id")
    .single();

  let chunkNote = "";
  if (jobRow) {
    try {
      const settings = await loadOrganizationKnowledgeSettings(
        supabase,
        authorized.membership.organization_id,
      );
      const indexed = await indexDocumentChunks({
        supabase,
        organizationId: authorized.membership.organization_id,
        businessUnitId: scopedBuId,
        documentId: insertedDoc.id,
        jobId: jobRow.id,
        userId: authorized.user.id,
        text: parsed.data.content,
        settings,
      });
      chunkNote = ` (${indexed.chunksCreated} searchable chunks${indexed.embedded ? ", embeddings generated" : ", keyword-indexed"})`;
    } catch (err) {
      await supabase
        .from("knowledge_processing_jobs")
        .update({
          status: "failed",
          stage: "failed",
          progress: 100,
          error_message: err instanceof Error ? err.message : "Indexing failed.",
        })
        .eq("id", jobRow.id);
    }
  }

  await recordKnowledgeAuditLog(supabase, {
    organizationId: authorized.membership.organization_id,
    businessUnitId: scopedBuId,
    entityType: "knowledge_document",
    entityId: insertedDoc.id,
    action: "create",
    actorId: authorized.user.id,
    details: { title: parsed.data.title, status: parsed.data.status },
  });

  revalidatePath("/knowledge");
  return { success: `Knowledge document saved${chunkNote}.` };
}

export async function updateKnowledgeDocumentAction(
  _previousState: KnowledgeActionState,
  formData: FormData,
): Promise<KnowledgeActionState> {
  const parsed = knowledgeDocumentUpdateSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      error: parsed.error.issues[0]?.message,
    };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required to update knowledge documents." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return { error: "Select an active business unit first." };
  }

  const supabase = await createSupabaseServerClient();
  const contentHash = createHash("sha256")
    .update(parsed.data.content)
    .digest("hex");
  const scopedBuId =
    parsed.data.visibility === "business_unit" ? context.activeUnit.id : null;

  const { error } = await supabase
    .from("knowledge_documents")
    .update({
      business_unit_id: scopedBuId,
      title: parsed.data.title,
      description: parsed.data.description || null,
      category: parsed.data.category,
      content: parsed.data.content,
      source: parsed.data.source || null,
      source_type: parsed.data.sourceType,
      author_attribution: parsed.data.authorAttribution || null,
      tags: splitCommaTags(parsed.data.tags),
      visibility: parsed.data.visibility,
      status: parsed.data.status,
      is_ai_generated: parsed.data.isAiGenerated,
      content_hash: contentHash,
      updated_by: authorized.user.id,
    })
    .eq("id", parsed.data.id)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) {
    return { error: "Knowledge document could not be updated." };
  }

  const { data: jobRow } = await supabase
    .from("knowledge_processing_jobs")
    .insert({
      organization_id: authorized.membership.organization_id,
      business_unit_id: scopedBuId,
      document_id: parsed.data.id,
      created_by: authorized.user.id,
      status: "processing",
      stage: "chunking",
      progress: 30,
      started_at: new Date().toISOString(),
    })
    .select("id")
    .single();

  if (jobRow) {
    try {
      const settings = await loadOrganizationKnowledgeSettings(
        supabase,
        authorized.membership.organization_id,
      );
      await indexDocumentChunks({
        supabase,
        organizationId: authorized.membership.organization_id,
        businessUnitId: scopedBuId,
        documentId: parsed.data.id,
        jobId: jobRow.id,
        userId: authorized.user.id,
        text: parsed.data.content,
        settings,
      });
    } catch (err) {
      await supabase
        .from("knowledge_processing_jobs")
        .update({
          status: "failed",
          stage: "failed",
          progress: 100,
          error_message: err instanceof Error ? err.message : "Re-indexing failed.",
        })
        .eq("id", jobRow.id);
    }
  }

  await recordKnowledgeAuditLog(supabase, {
    organizationId: authorized.membership.organization_id,
    businessUnitId: scopedBuId,
    entityType: "knowledge_document",
    entityId: parsed.data.id,
    action: "update",
    actorId: authorized.user.id,
    details: { title: parsed.data.title, status: parsed.data.status },
  });

  revalidatePath("/knowledge");
  return { success: "Knowledge document updated and re-indexed." };
}

export async function transitionKnowledgeDocumentStatusAction(
  documentId: string,
  nextStatus: "draft" | "reviewed" | "approved" | "archived",
): Promise<KnowledgeActionState> {
  const statusParsed = knowledgeStatusEnum.safeParse(nextStatus);
  if (!statusParsed.success) return { error: "Invalid status." };

  const requiredRoles =
    nextStatus === "approved" || nextStatus === "archived"
      ? ADMIN_ROLES
      : WRITE_ROLES;

  let authorized;
  try {
    authorized = await requireOrganizationRole(requiredRoles);
  } catch {
    return {
      error: "Manager, admin, or owner role is required to approve or archive.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("knowledge_documents")
    .update({ status: nextStatus, updated_by: authorized.user.id })
    .eq("id", documentId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: "Could not update document status." };

  await recordKnowledgeAuditLog(supabase, {
    organizationId: authorized.membership.organization_id,
    entityType: "knowledge_document",
    entityId: documentId,
    action: `status_${nextStatus}`,
    actorId: authorized.user.id,
  });

  revalidatePath("/knowledge");
  return { success: `Document marked as ${nextStatus}.` };
}

export async function deleteKnowledgeDocumentAction(
  documentId: string,
): Promise<KnowledgeActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(ADMIN_ROLES);
  } catch {
    return { error: "Manager, admin, or owner permission required to delete." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: existing } = await supabase
    .from("knowledge_documents")
    .select("storage_path")
    .eq("id", documentId)
    .eq("organization_id", authorized.membership.organization_id)
    .maybeSingle();

  if (existing?.storage_path) {
    await supabase.storage
      .from("knowledge-documents")
      .remove([existing.storage_path]);
  }

  const { error } = await supabase
    .from("knowledge_documents")
    .delete()
    .eq("id", documentId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: "Document could not be deleted." };

  await recordKnowledgeAuditLog(supabase, {
    organizationId: authorized.membership.organization_id,
    entityType: "knowledge_document",
    entityId: documentId,
    action: "delete",
    actorId: authorized.user.id,
  });

  revalidatePath("/knowledge");
  return { success: "Knowledge document deleted." };
}

export async function createKnowledgeSourceAction(
  _previousState: KnowledgeActionState,
  formData: FormData,
): Promise<KnowledgeActionState> {
  const parsed = knowledgeSourceSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      error: parsed.error.issues[0]?.message,
    };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required to save knowledge sources." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return { error: "Select an active business unit first." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("knowledge_sources")
    .insert({
      organization_id: authorized.membership.organization_id,
      business_unit_id: context.activeUnit.id,
      title: parsed.data.title,
      url: parsed.data.url || null,
      source_type: parsed.data.sourceType,
      author_attribution: parsed.data.authorAttribution || null,
      license_or_access_note: parsed.data.licenseOrAccessNote || null,
      summary: parsed.data.summary || null,
      is_ai_summary: parsed.data.isAiSummary,
      tags: splitCommaTags(parsed.data.tags),
      status: parsed.data.status,
      created_by: authorized.user.id,
      updated_by: authorized.user.id,
    })
    .select("id")
    .single();

  if (error || !data) return { error: "Knowledge source could not be created." };

  await recordKnowledgeAuditLog(supabase, {
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
    entityType: "knowledge_source",
    entityId: data.id,
    action: "create",
    actorId: authorized.user.id,
  });

  revalidatePath("/knowledge");
  return { success: "Source metadata saved." };
}

export async function importPhase3ExternalReferencesAction(): Promise<KnowledgeActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required to import references." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: existing } = await supabase
    .from("knowledge_sources")
    .select("url")
    .eq("organization_id", authorized.membership.organization_id)
    .not("url", "is", null);

  const existingUrls = new Set(
    (existing ?? []).map((row) => row.url?.toLowerCase()),
  );
  const toInsert = PHASE_3_EXTERNAL_REFERENCES.filter(
    (ref) => !existingUrls.has(ref.url.toLowerCase()),
  );

  if (toInsert.length === 0) {
    return { success: "All recommended external references are already saved." };
  }

  const { error } = await supabase.from("knowledge_sources").insert(
    toInsert.map((ref) => ({
      organization_id: authorized.membership.organization_id,
      business_unit_id: null,
      title: ref.title,
      url: ref.url,
      source_type: "external_reference",
      author_attribution: ref.authorAttribution,
      license_or_access_note: ref.licenseOrAccessNote,
      tags: [...ref.tags],
      status: "approved",
      created_by: authorized.user.id,
      updated_by: authorized.user.id,
    })),
  );

  if (error) return { error: "Could not import external references." };

  revalidatePath("/knowledge");
  return {
    success: `Imported ${toInsert.length} external reference metadata links (no restricted content scraped).`,
  };
}

export async function deleteKnowledgeSourceAction(
  sourceId: string,
): Promise<KnowledgeActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(ADMIN_ROLES);
  } catch {
    return { error: "Manager, admin, or owner permission required." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("knowledge_sources")
    .delete()
    .eq("id", sourceId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: "Could not delete source." };
  revalidatePath("/knowledge");
  return { success: "Source deleted." };
}

export async function createSalesPlaybookAction(
  _previousState: KnowledgeActionState,
  formData: FormData,
): Promise<KnowledgeActionState> {
  const parsed = salesPlaybookSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      error: parsed.error.issues[0]?.message,
    };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required to create playbooks." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return { error: "Select an active business unit first." };
  }

  const supabase = await createSupabaseServerClient();
  const scopedBuId =
    parsed.data.visibility === "business_unit" ? context.activeUnit.id : null;

  const { data, error } = await supabase
    .from("sales_playbooks")
    .insert({
      organization_id: authorized.membership.organization_id,
      business_unit_id: scopedBuId,
      title: parsed.data.title,
      four_cs_stage: parsed.data.fourCsStage,
      category: parsed.data.category || null,
      visibility: parsed.data.visibility,
      objective: parsed.data.objective || null,
      target_audience: parsed.data.targetAudience || null,
      when_to_use: parsed.data.whenToUse || null,
      steps: splitLines(parsed.data.steps),
      example_scripts: splitLines(parsed.data.exampleScripts),
      common_mistakes: splitLines(parsed.data.commonMistakes),
      success_criteria: splitLines(parsed.data.successCriteria),
      source_references: splitLines(parsed.data.sourceReferences),
      tags: splitCommaTags(parsed.data.tags),
      status: parsed.data.status,
      created_by: authorized.user.id,
      updated_by: authorized.user.id,
    })
    .select("id")
    .single();

  if (error || !data) return { error: "Sales playbook could not be created." };

  await recordKnowledgeAuditLog(supabase, {
    organizationId: authorized.membership.organization_id,
    businessUnitId: scopedBuId,
    entityType: "sales_playbook",
    entityId: data.id,
    action: "create",
    actorId: authorized.user.id,
  });

  revalidatePath("/knowledge");
  return { success: "Sales playbook created." };
}

export async function updateSalesPlaybookAction(
  playbookId: string,
  _previousState: KnowledgeActionState,
  formData: FormData,
): Promise<KnowledgeActionState> {
  const parsed = salesPlaybookSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      error: parsed.error.issues[0]?.message,
    };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required to update playbooks." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return { error: "Select an active business unit first." };
  }

  const supabase = await createSupabaseServerClient();
  const scopedBuId =
    parsed.data.visibility === "business_unit" ? context.activeUnit.id : null;

  const { error } = await supabase
    .from("sales_playbooks")
    .update({
      business_unit_id: scopedBuId,
      title: parsed.data.title,
      four_cs_stage: parsed.data.fourCsStage,
      category: parsed.data.category || null,
      visibility: parsed.data.visibility,
      objective: parsed.data.objective || null,
      target_audience: parsed.data.targetAudience || null,
      when_to_use: parsed.data.whenToUse || null,
      steps: splitLines(parsed.data.steps),
      example_scripts: splitLines(parsed.data.exampleScripts),
      common_mistakes: splitLines(parsed.data.commonMistakes),
      success_criteria: splitLines(parsed.data.successCriteria),
      source_references: splitLines(parsed.data.sourceReferences),
      tags: splitCommaTags(parsed.data.tags),
      status: parsed.data.status,
      updated_by: authorized.user.id,
    })
    .eq("id", playbookId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: "Sales playbook could not be updated." };

  await recordKnowledgeAuditLog(supabase, {
    organizationId: authorized.membership.organization_id,
    businessUnitId: scopedBuId,
    entityType: "sales_playbook",
    entityId: playbookId,
    action: "update",
    actorId: authorized.user.id,
  });

  revalidatePath("/knowledge");
  return { success: "Sales playbook updated." };
}

export async function transitionPlaybookStatusAction(
  playbookId: string,
  status: "draft" | "reviewed" | "approved" | "archived",
): Promise<KnowledgeActionState> {
  const roles =
    status === "approved" || status === "archived" ? ADMIN_ROLES : WRITE_ROLES;
  let authorized;
  try {
    authorized = await requireOrganizationRole(roles);
  } catch {
    return { error: "Manager, admin, or owner role required to approve/archive." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("sales_playbooks")
    .update({ status, updated_by: authorized.user.id })
    .eq("id", playbookId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: "Playbook status update failed." };
  revalidatePath("/knowledge");
  return { success: `Playbook marked as ${status}.` };
}

export async function seedStarter4CsPlaybooksAction(): Promise<KnowledgeActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return { error: "Select an active business unit first." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: existing } = await supabase
    .from("sales_playbooks")
    .select("title")
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id);

  const existingTitles = new Set((existing ?? []).map((p) => p.title));
  const missing = STARTER_4CS_PLAYBOOKS.filter(
    (pb) => !existingTitles.has(`${pb.title} (${context.activeUnit!.name})`),
  );

  if (missing.length === 0) {
    return {
      success: `4Cs starter playbooks are already loaded for ${context.activeUnit.name}.`,
    };
  }

  const { error } = await supabase.from("sales_playbooks").insert(
    missing.map((pb) => ({
      organization_id: authorized.membership.organization_id,
      business_unit_id: context.activeUnit!.id,
      title: `${pb.title} (${context.activeUnit!.name})`,
      four_cs_stage: pb.fourCsStage,
      visibility: "business_unit",
      objective: pb.objective,
      target_audience: pb.targetAudience,
      when_to_use: pb.whenToUse,
      steps: pb.steps,
      example_scripts: pb.exampleScripts,
      common_mistakes: pb.commonMistakes,
      success_criteria: pb.successCriteria,
      source_references: pb.sourceReferences,
      status: "draft",
      created_by: authorized.user.id,
      updated_by: authorized.user.id,
    })),
  );

  if (error) return { error: "Could not load starter 4Cs playbooks." };

  revalidatePath("/knowledge");
  return {
    success: `Loaded ${missing.length} draft 4Cs playbooks for ${context.activeUnit.name}. Review and approve before production use.`,
  };
}

export async function createObjectionAction(
  _previousState: KnowledgeActionState,
  formData: FormData,
): Promise<KnowledgeActionState> {
  const parsed = objectionSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      error: parsed.error.issues[0]?.message,
    };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required to create objection responses." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return { error: "Select an active business unit first." };
  }

  const supabase = await createSupabaseServerClient();
  const isApproved = parsed.data.status === "approved";

  const { data, error } = await supabase
    .from("objection_library")
    .insert({
      organization_id: authorized.membership.organization_id,
      business_unit_id: context.activeUnit.id,
      category: parsed.data.category,
      objection: parsed.data.objection,
      underlying_concern: parsed.data.underlyingConcern || null,
      recommended_response: parsed.data.recommendedResponse || null,
      follow_up_question: parsed.data.followUpQuestion || null,
      supporting_framework: parsed.data.supportingFramework || null,
      relevant_service_id: parsed.data.relevantServiceId || null,
      source_reference: parsed.data.sourceReference || null,
      tags: splitCommaTags(parsed.data.tags),
      status: parsed.data.status,
      approved_by: isApproved ? authorized.user.id : null,
      approved_at: isApproved ? new Date().toISOString() : null,
      created_by: authorized.user.id,
      updated_by: authorized.user.id,
    })
    .select("id")
    .single();

  if (error || !data) return { error: "Objection could not be created." };

  await recordKnowledgeAuditLog(supabase, {
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
    entityType: "objection_library",
    entityId: data.id,
    action: "create",
    actorId: authorized.user.id,
  });

  revalidatePath("/knowledge");
  return { success: "Objection response created." };
}

export async function updateObjectionAction(
  objectionId: string,
  _previousState: KnowledgeActionState,
  formData: FormData,
): Promise<KnowledgeActionState> {
  const parsed = objectionSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      error: parsed.error.issues[0]?.message,
    };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required to update objections." };
  }

  const supabase = await createSupabaseServerClient();
  const isApproved = parsed.data.status === "approved";

  const { error } = await supabase
    .from("objection_library")
    .update({
      category: parsed.data.category,
      objection: parsed.data.objection,
      underlying_concern: parsed.data.underlyingConcern || null,
      recommended_response: parsed.data.recommendedResponse || null,
      follow_up_question: parsed.data.followUpQuestion || null,
      supporting_framework: parsed.data.supportingFramework || null,
      relevant_service_id: parsed.data.relevantServiceId || null,
      source_reference: parsed.data.sourceReference || null,
      tags: splitCommaTags(parsed.data.tags),
      status: parsed.data.status,
      approved_by: isApproved ? authorized.user.id : null,
      approved_at: isApproved ? new Date().toISOString() : null,
      updated_by: authorized.user.id,
    })
    .eq("id", objectionId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: "Objection could not be updated." };

  revalidatePath("/knowledge");
  return { success: "Objection updated." };
}

export async function transitionObjectionStatusAction(
  objectionId: string,
  status: "draft" | "reviewed" | "approved" | "archived",
): Promise<KnowledgeActionState> {
  const roles =
    status === "approved" || status === "archived" ? ADMIN_ROLES : WRITE_ROLES;
  let authorized;
  try {
    authorized = await requireOrganizationRole(roles);
  } catch {
    return { error: "Manager, admin, or owner role required to approve/archive." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("objection_library")
    .update({
      status,
      approved_by: status === "approved" ? authorized.user.id : null,
      approved_at: status === "approved" ? new Date().toISOString() : null,
      updated_by: authorized.user.id,
    })
    .eq("id", objectionId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: "Could not update objection status." };
  revalidatePath("/knowledge");
  return { success: `Objection marked as ${status}.` };
}

export async function seedInitialObjectionsAction(): Promise<KnowledgeActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return { error: "Select an active business unit first." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: existing } = await supabase
    .from("objection_library")
    .select("category")
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id);

  const existingCategories = new Set((existing ?? []).map((o) => o.category));
  const missing = INITIAL_OBJECTION_TEMPLATES.filter(
    (item) => !existingCategories.has(item.category),
  );

  if (missing.length === 0) {
    return {
      success: `All 11 initial objection categories are already populated for ${context.activeUnit.name}.`,
    };
  }

  const { error } = await supabase.from("objection_library").insert(
    missing.map((item) => ({
      organization_id: authorized.membership.organization_id,
      business_unit_id: context.activeUnit!.id,
      category: item.category,
      objection: item.objection,
      underlying_concern: item.underlyingConcern,
      recommended_response: item.recommendedResponse,
      follow_up_question: item.followUpQuestion,
      supporting_framework: item.supportingFramework,
      source_reference: "EMERALD CAS Starter Objection Framework (Draft — customize & approve)",
      status: "draft",
      created_by: authorized.user.id,
      updated_by: authorized.user.id,
    })),
  );

  if (error) return { error: "Could not load initial objection categories." };

  revalidatePath("/knowledge");
  return {
    success: `Loaded ${missing.length} draft objection frameworks for ${context.activeUnit.name}. Customize and approve them for AI grounding.`,
  };
}

export async function createSalesTemplateAction(
  _previousState: KnowledgeActionState,
  formData: FormData,
): Promise<KnowledgeActionState> {
  const parsed = salesTemplateSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      error: parsed.error.issues[0]?.message,
    };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required to create templates." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return { error: "Select an active business unit first." };
  }

  const detectedVars = extractTemplateVariables(parsed.data.templateText);
  const manualVars = splitCommaTags(parsed.data.variables);
  const variables = [...new Set([...detectedVars, ...manualVars])];

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("sales_templates")
    .insert({
      organization_id: authorized.membership.organization_id,
      business_unit_id: context.activeUnit.id,
      title: parsed.data.title,
      channel: parsed.data.channel,
      four_cs_stage: parsed.data.fourCsStage || null,
      category: parsed.data.category || null,
      template_text: parsed.data.templateText,
      variables,
      source_reference: parsed.data.sourceReference || null,
      tags: splitCommaTags(parsed.data.tags),
      status: parsed.data.status,
      created_by: authorized.user.id,
      updated_by: authorized.user.id,
    })
    .select("id")
    .single();

  if (error || !data) return { error: "Message template could not be created." };

  await recordKnowledgeAuditLog(supabase, {
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
    entityType: "sales_template",
    entityId: data.id,
    action: "create",
    actorId: authorized.user.id,
  });

  revalidatePath("/knowledge");
  return { success: "Message template saved." };
}

export async function transitionTemplateStatusAction(
  templateId: string,
  status: "draft" | "reviewed" | "approved" | "archived",
): Promise<KnowledgeActionState> {
  const roles =
    status === "approved" || status === "archived" ? ADMIN_ROLES : WRITE_ROLES;
  let authorized;
  try {
    authorized = await requireOrganizationRole(roles);
  } catch {
    return { error: "Manager, admin, or owner role required to approve/archive." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("sales_templates")
    .update({ status, updated_by: authorized.user.id })
    .eq("id", templateId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: "Template status update failed." };
  revalidatePath("/knowledge");
  return { success: `Template marked as ${status}.` };
}

export async function updateKnowledgeSettingsAction(
  _previousState: KnowledgeActionState,
  formData: FormData,
): Promise<KnowledgeActionState> {
  const parsed = knowledgeSettingsSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      error: parsed.error.issues[0]?.message,
    };
  }

  if (parsed.data.chunkOverlap >= parsed.data.chunkSize) {
    return { error: "Chunk overlap must be smaller than chunk size." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(ADMIN_ROLES);
  } catch {
    return { error: "Manager, admin, or owner permission required for settings." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("knowledge_settings").upsert(
    {
      organization_id: authorized.membership.organization_id,
      embedding_model: parsed.data.embeddingModel,
      embedding_dimensions: parsed.data.embeddingDimensions,
      chunk_size: parsed.data.chunkSize,
      chunk_overlap: parsed.data.chunkOverlap,
      max_retrieval_chunks: parsed.data.maxRetrievalChunks,
      similarity_threshold: parsed.data.similarityThreshold,
      max_file_size_mb: parsed.data.maxFileSizeMb,
      updated_by: authorized.user.id,
    },
    { onConflict: "organization_id" },
  );

  if (error) return { error: "Could not save knowledge settings." };

  revalidatePath("/knowledge");
  return { success: "Knowledge & RAG settings saved." };
}
