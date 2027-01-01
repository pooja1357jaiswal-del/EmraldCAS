import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { executeN8nWorkflowWithRetry } from "@/lib/n8n/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const bodySchema = z.object({
  workflowId: z.string().uuid(),
  payload: z.record(z.string(), z.unknown()).default({}),
  idempotencyKey: z.string().trim().min(4).max(160).optional(),
});

export async function POST(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager", "sales"]);
  } catch {
    return NextResponse.json({ error: "Permission required." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payload." },
      { status: 400 },
    );
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();
  const idempotencyKey = parsed.data.idempotencyKey || `api:${parsed.data.workflowId}:${Date.now()}`;

  // Idempotency check
  const { data: dup } = await supabase
    .from("automation_executions")
    .select("id, status")
    .eq("organization_id", orgId)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();

  if (dup) {
    return NextResponse.json({ ok: true, duplicate: true, executionId: dup.id, status: dup.status });
  }

  const [wfRes, cfgRes] = await Promise.all([
    supabase
      .from("automation_workflows")
      .select("id, enabled, n8n_workflow_id, business_unit_id, retry_policy")
      .eq("id", parsed.data.workflowId)
      .eq("organization_id", orgId)
      .maybeSingle(),
    supabase
      .from("n8n_integrations")
      .select("base_url")
      .eq("organization_id", orgId)
      .maybeSingle(),
  ]);

  if (!wfRes.data) return NextResponse.json({ error: "Workflow not found." }, { status: 404 });
  if (!wfRes.data.enabled) return NextResponse.json({ error: "Workflow disabled." }, { status: 409 });
  if (!wfRes.data.n8n_workflow_id) {
    return NextResponse.json({ error: "Workflow has no n8n_workflow_id mapped." }, { status: 400 });
  }

  const result = await executeN8nWorkflowWithRetry({
    baseUrl: cfgRes.data?.base_url,
    n8nWorkflowId: wfRes.data.n8n_workflow_id,
    payload: { ...parsed.data.payload, organizationId: orgId },
    idempotencyKey,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.statusCode });
  }
  return NextResponse.json({ ok: true, attempts: result.attempts, data: result.data });
}
