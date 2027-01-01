import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { runCentralAiOrchestration } from "@/lib/ai/orchestrator";
import { aiAssistantRequestSchema } from "@/lib/ai/schemas";
import { getKnowledgeAIConfigStatus } from "@/lib/knowledge/ai-provider";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = aiAssistantRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request." },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const result = await runCentralAiOrchestration({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessProfileId: parsed.data.businessProfileId,
    userId: authorized.user.id,
    feature: parsed.data.feature,
    prompt: parsed.data.prompt,
    prospectId: parsed.data.prospectId || null,
    channel: parsed.data.channel,
    objectionText: parsed.data.objectionText,
    tone: parsed.data.tone,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, injectionWarnings: result.injectionWarnings },
      { status: result.statusCode },
    );
  }

  return NextResponse.json({
    ok: true,
    result: result.data,
    model: result.model,
    usage: result.usage,
    injectionWarnings: result.injectionWarnings,
  });
}

export async function GET() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const [usageRes, recRes, policyRes] = await Promise.all([
    supabase
      .from("ai_usage_logs")
      .select("id, feature, provider, model, status, total_tokens, estimated_cost_usd, latency_ms, created_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("ai_recommendations")
      .select("id, title, reason, priority, status, expected_objective, uncertainty_note, created_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("ai_autonomy_policies")
      .select("autonomy_level, require_approval_for_outreach, require_approval_for_crm_writes, daily_request_limit")
      .eq("organization_id", orgId)
      .limit(1)
      .maybeSingle(),
  ]);

  return NextResponse.json({
    config: getKnowledgeAIConfigStatus(),
    usageLogs: usageRes.data ?? [],
    recommendations: recRes.data ?? [],
    policy: policyRes.data ?? {
      autonomy_level: 4,
      require_approval_for_outreach: true,
      require_approval_for_crm_writes: true,
      daily_request_limit: 250,
    },
  });
}
