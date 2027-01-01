import type { SupabaseClient } from "@supabase/supabase-js";

export async function recordKnowledgeAuditLog(
  supabase: SupabaseClient,
  params: {
    organizationId: string;
    businessUnitId?: string | null;
    entityType:
      | "knowledge_document"
      | "knowledge_source"
      | "sales_playbook"
      | "objection_library"
      | "sales_template"
      | "knowledge_processing_job"
      | "knowledge_settings";
    entityId: string;
    action: string;
    actorId: string;
    details?: Record<string, unknown>;
  },
) {
  const { error } = await supabase.from("knowledge_audit_logs").insert({
    organization_id: params.organizationId,
    business_unit_id: params.businessUnitId ?? null,
    entity_type: params.entityType,
    entity_id: params.entityId,
    action: params.action,
    actor_id: params.actorId,
    details: params.details ?? {},
  });

  if (error) {
    console.warn("[knowledge-audit] Audit entry skipped", {
      code: error.code,
      message: error.message,
      entityType: params.entityType,
      action: params.action,
    });
  }
}
