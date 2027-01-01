import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { AutomationWorkspace } from "@/features/automation/automation-workspace";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getN8nConfigStatus } from "@/lib/n8n/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AutomationPage() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const [integrationRes, workflowsRes, executionsRes, approvalsCountRes] = await Promise.all([
    supabase
      .from("n8n_integrations")
      .select("base_url, webhook_callback_url, enabled, last_health_check_at, last_health_status, last_health_error")
      .eq("organization_id", orgId)
      .maybeSingle(),
    supabase
      .from("automation_workflows")
      .select("id, workflow_key, name, description, category, trigger_type, n8n_workflow_id, enabled, last_execution_at, last_status, last_error")
      .eq("organization_id", orgId)
      .order("category", { ascending: true }),
    supabase
      .from("automation_executions")
      .select("id, workflow_id, idempotency_key, status, attempt_count, max_attempts, error_message, started_at")
      .eq("organization_id", orgId)
      .order("started_at", { ascending: false })
      .limit(50),
    supabase
      .from("outreach_messages")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("status", "pending_approval"),
  ]);

  const n8nConfig = getN8nConfigStatus(integrationRes.data?.base_url);

  return (
    <AppShell>
      <AutomationWorkspace
        n8nConfig={n8nConfig}
        integration={integrationRes.data ?? null}
        workflows={workflowsRes.data ?? []}
        executions={executionsRes.data ?? []}
        pendingApprovalsCount={approvalsCountRes.count ?? 0}
        canManage={["owner", "admin", "manager"].includes(authorized.membership.role)}
      />
    </AppShell>
  );
}
