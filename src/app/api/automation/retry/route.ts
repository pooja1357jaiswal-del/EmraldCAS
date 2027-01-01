import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { executeN8nWorkflowWithRetry } from "@/lib/n8n/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const bodySchema = z.object({ executionId: z.string().uuid() });

export async function POST(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  } catch {
    return NextResponse.json({ error: "Permission required." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid executionId." }, { status: 400 });
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: exec } = await supabase
    .from("automation_executions")
    .select("id, workflow_id, request_payload")
    .eq("id", parsed.data.executionId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!exec) return NextResponse.json({ error: "Execution not found." }, { status: 404 });

  const [wfRes, cfgRes] = await Promise.all([
    supabase
      .from("automation_workflows")
      .select("n8n_workflow_id")
      .eq("id", exec.workflow_id)
      .eq("organization_id", orgId)
      .maybeSingle(),
    supabase
      .from("n8n_integrations")
      .select("base_url")
      .eq("organization_id", orgId)
      .maybeSingle(),
  ]);

  if (!wfRes.data?.n8n_workflow_id) {
    return NextResponse.json({ error: "Workflow has no n8n_workflow_id mapped." }, { status: 400 });
  }

  const res = await executeN8nWorkflowWithRetry({
    baseUrl: cfgRes.data?.base_url,
    n8nWorkflowId: wfRes.data.n8n_workflow_id,
    payload: (exec.request_payload as Record<string, unknown>) ?? {},
    idempotencyKey: `retry:${exec.id}:${Date.now()}`,
  });

  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.statusCode });
  return NextResponse.json({ ok: true, attempts: res.attempts, data: res.data });
}
