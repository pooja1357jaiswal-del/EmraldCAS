"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { checkN8nHealth, executeN8nWorkflowWithRetry } from "@/lib/n8n/client";
import { WORKFLOW_CATALOG } from "@/lib/n8n/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AutomationActionState = {
  error?: string;
  success?: string;
};

const integrationConfigSchema = z.object({
  baseUrl: z.string().trim().url("Enter a valid https/http URL").or(z.literal("")),
  webhookCallbackUrl: z.string().trim().max(400).optional().or(z.literal("")),
  enabled: z.boolean().default(false),
});

export async function saveN8nIntegrationAction(
  _prev: AutomationActionState,
  formData: FormData,
): Promise<AutomationActionState> {
  const parsed = integrationConfigSchema.safeParse({
    baseUrl: String(formData.get("baseUrl") ?? ""),
    webhookCallbackUrl: String(formData.get("webhookCallbackUrl") ?? ""),
    enabled: formData.get("enabled") === "on",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid n8n settings." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin"]);
  } catch {
    return { error: "Owner or admin permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { error } = await supabase.from("n8n_integrations").upsert(
    {
      organization_id: orgId,
      base_url: parsed.data.baseUrl || null,
      webhook_callback_url: parsed.data.webhookCallbackUrl || null,
      enabled: parsed.data.enabled,
      updated_by: authorized.user.id,
    },
    { onConflict: "organization_id" },
  );

  if (error) return { error: error.message };

  await supabase.from("automation_audit_logs").insert({
    organization_id: orgId,
    actor_id: authorized.user.id,
    action: "n8n_integration_updated",
    target_type: "n8n_integrations",
    metadata: { enabled: parsed.data.enabled, hasBaseUrl: Boolean(parsed.data.baseUrl) },
  });

  revalidatePath("/automation");
  return { success: "n8n integration settings saved (API keys remain server-side in env)." };
}

export async function checkN8nHealthAction(): Promise<AutomationActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  } catch {
    return { error: "Permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: cfg } = await supabase
    .from("n8n_integrations")
    .select("base_url")
    .eq("organization_id", orgId)
    .maybeSingle();

  const health = await checkN8nHealth(cfg?.base_url);

  await supabase.from("n8n_integrations").upsert(
    {
      organization_id: orgId,
      base_url: cfg?.base_url ?? null,
      last_health_check_at: new Date().toISOString(),
      last_health_status: health.status,
      last_health_error: health.error ?? null,
      updated_by: authorized.user.id,
    },
    { onConflict: "organization_id" },
  );

  revalidatePath("/automation");
  if (health.status === "connected") {
    return { success: "n8n server connected and responding." };
  }
  return { error: health.error ?? `n8n status: ${health.status}` };
}

export async function seedWorkflowCatalogAction(): Promise<AutomationActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  } catch {
    return { error: "Manager, admin, or owner permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const context = await getActiveBusinessUnitContext();
  const supabase = await createSupabaseServerClient();

  let added = 0;
  for (const wf of WORKFLOW_CATALOG) {
    const { data: existing } = await supabase
      .from("automation_workflows")
      .select("id")
      .eq("organization_id", orgId)
      .eq("workflow_key", wf.workflowKey)
      .maybeSingle();
    if (existing) continue;

    const { error } = await supabase.from("automation_workflows").insert({
      organization_id: orgId,
      business_unit_id: context.activeUnit?.id ?? null,
      workflow_key: wf.workflowKey,
      name: wf.name,
      description: wf.description,
      category: wf.category,
      trigger_type: wf.triggerType,
      input_schema: wf.inputSchema,
      retry_policy: wf.retryPolicy,
      enabled: true,
    });
    if (!error) added += 1;
  }

  revalidatePath("/automation");
  return {
    success:
      added > 0
        ? `Registered ${added} workflow(s) in catalog.`
        : "All 14 catalog workflows are already registered.",
  };
}

export async function toggleWorkflowEnabledAction(
  workflowId: string,
  enabled: boolean,
): Promise<AutomationActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  } catch {
    return { error: "Permission required." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("automation_workflows")
    .update({ enabled })
    .eq("id", workflowId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: error.message };
  revalidatePath("/automation");
  return { success: enabled ? "Workflow enabled." : "Workflow disabled." };
}

export async function updateWorkflowN8nIdAction(
  workflowId: string,
  n8nWorkflowId: string,
): Promise<AutomationActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin"]);
  } catch {
    return { error: "Admin or owner permission required." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("automation_workflows")
    .update({ n8n_workflow_id: n8nWorkflowId.trim() || null })
    .eq("id", workflowId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: error.message };
  revalidatePath("/automation");
  return { success: "n8n workflow mapping updated." };
}

export async function executeWorkflowAction(
  workflowId: string,
  payloadJson = "{}",
): Promise<AutomationActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager", "sales"]);
  } catch {
    return { error: "Permission required." };
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(payloadJson || "{}") as Record<string, unknown>;
  } catch {
    return { error: "Input payload must be valid JSON." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const [wfRes, cfgRes] = await Promise.all([
    supabase
      .from("automation_workflows")
      .select("id, name, enabled, n8n_workflow_id, business_unit_id, retry_policy")
      .eq("id", workflowId)
      .eq("organization_id", orgId)
      .maybeSingle(),
    supabase
      .from("n8n_integrations")
      .select("base_url")
      .eq("organization_id", orgId)
      .maybeSingle(),
  ]);

  if (!wfRes.data) return { error: "Workflow not found." };
  if (!wfRes.data.enabled) return { error: "Workflow is disabled." };
  if (!wfRes.data.n8n_workflow_id) {
    return { error: "Map an n8n Workflow ID to this catalog item before executing." };
  }

  const idempotencyKey = `exec:${workflowId}:${Date.now()}`;
  const maxAttempts = Number(
    (wfRes.data.retry_policy as { maxAttempts?: number } | null)?.maxAttempts ?? 3,
  );
  const backoffMs = Number(
    (wfRes.data.retry_policy as { backoffMs?: number } | null)?.backoffMs ?? 500,
  );

  const { data: exec } = await supabase
    .from("automation_executions")
    .insert({
      organization_id: orgId,
      business_unit_id: wfRes.data.business_unit_id,
      workflow_id: workflowId,
      idempotency_key: idempotencyKey,
      status: "running",
      attempt_count: 1,
      max_attempts: maxAttempts,
      request_payload: payload,
      triggered_by: authorized.user.id,
    })
    .select("id")
    .single();

  const res = await executeN8nWorkflowWithRetry({
    baseUrl: cfgRes.data?.base_url,
    n8nWorkflowId: wfRes.data.n8n_workflow_id,
    payload: { ...payload, organizationId: orgId, workflowId },
    idempotencyKey,
    maxAttempts,
    backoffMs,
  });

  const nowIso = new Date().toISOString();
  if (exec) {
    await supabase
      .from("automation_executions")
      .update({
        status: res.ok ? "succeeded" : "failed",
        attempt_count: res.attempts || 1,
        response_payload: res.ok ? res.data : null,
        error_message: res.ok ? null : res.error,
        completed_at: nowIso,
      })
      .eq("id", exec.id);
  }

  await supabase
    .from("automation_workflows")
    .update({
      last_execution_at: nowIso,
      last_status: res.ok ? "succeeded" : "failed",
      last_error: res.ok ? null : res.error,
    })
    .eq("id", workflowId);

  revalidatePath("/automation");
  return res.ok ? { success: `Executed "${wfRes.data.name}" (${res.attempts} attempt).` } : { error: res.error };
}

export async function retryExecutionAction(
  executionId: string,
): Promise<AutomationActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  } catch {
    return { error: "Manager, admin, or owner permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: exec } = await supabase
    .from("automation_executions")
    .select("id, workflow_id, request_payload")
    .eq("id", executionId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!exec) return { error: "Execution record not found." };
  return executeWorkflowAction(
    exec.workflow_id,
    JSON.stringify(exec.request_payload ?? {}),
  );
}
