import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { AiAssistantWorkspace } from "@/features/ai-assistant/ai-assistant-workspace";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { getKnowledgeAIConfigStatus } from "@/lib/knowledge/ai-provider";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AiAssistantPage() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }

  const orgId = authorized.membership.organization_id;
  const context = await getActiveBusinessUnitContext().catch(() => null);
  const supabase = await createSupabaseServerClient();

  const [profilesRes, prospectsRes, usageRes, recRes, policyRes] = await Promise.all([
    supabase
      .from("business_units")
      .select("id, name, industry, currency")
      .eq("organization_id", orgId)
      .eq("status", "active")
      .order("name", { ascending: true }),
    supabase
      .from("prospects")
      .select("id, business_unit_id, business_name, industry, qualification_status")
      .eq("organization_id", orgId)
      .limit(300),
    supabase
      .from("ai_usage_logs")
      .select("id, feature, provider, model, status, total_tokens, estimated_cost_usd, latency_ms, created_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("ai_recommendations")
      .select("id, title, reason, priority, status, expected_objective, uncertainty_note")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("ai_autonomy_policies")
      .select("autonomy_level")
      .eq("organization_id", orgId)
      .limit(1)
      .maybeSingle(),
  ]);

  const aiConfig = getKnowledgeAIConfigStatus();
  const initialProfileId =
    context?.activeUnit?.id ?? profilesRes.data?.[0]?.id ?? "";

  return (
    <AppShell>
      <AiAssistantWorkspace
        businessProfiles={profilesRes.data ?? []}
        initialProfileId={initialProfileId}
        prospects={prospectsRes.data ?? []}
        usageLogs={usageRes.data ?? []}
        recommendations={recRes.data ?? []}
        aiConfigured={aiConfig.chatConfigured}
        chatModel={aiConfig.chatModel}
        autonomyLevel={policyRes.data?.autonomy_level ?? 4}
      />
    </AppShell>
  );
}
