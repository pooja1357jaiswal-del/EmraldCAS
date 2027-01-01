import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { generateConversationSummary } from "@/lib/conversations/ai-engine";
import { summarizeRequestSchema } from "@/lib/conversations/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationRole([
      "owner",
      "admin",
      "manager",
      "sales",
      "researcher",
    ]);
  } catch {
    return NextResponse.json({ error: "Permission required." }, { status: 403 });
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return NextResponse.json(
      { error: "Active business unit required." },
      { status: 400 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = summarizeRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid summary request." },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;

  const { data: conv } = await supabase
    .from("conversations")
    .select("id, prospect_id")
    .eq("id", parsed.data.conversationId)
    .eq("organization_id", orgId)
    .eq("business_unit_id", buId)
    .maybeSingle();

  if (!conv) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }

  const [prospectRes, messagesRes, objectionsRes, prevCountRes] =
    await Promise.all([
      supabase
        .from("prospects")
        .select("business_name")
        .eq("id", conv.prospect_id)
        .maybeSingle(),
      supabase
        .from("conversation_messages")
        .select("direction, channel, content, sent_or_received_at")
        .eq("conversation_id", conv.id)
        .eq("organization_id", orgId)
        .order("sent_or_received_at", { ascending: true })
        .limit(50),
      supabase
        .from("conversation_objections")
        .select("original_statement, objection_category, status")
        .eq("conversation_id", conv.id)
        .eq("organization_id", orgId),
      supabase
        .from("conversation_summaries")
        .select("id", { count: "exact", head: true })
        .eq("conversation_id", conv.id)
        .eq("summary_type", parsed.data.summaryType),
    ]);

  const messages = (messagesRes.data ?? []) as Array<{
    direction: string;
    channel: string;
    content: string;
    sent_or_received_at: string;
  }>;
  if (messages.length === 0) {
    return NextResponse.json(
      { error: "No messages exist in this conversation yet." },
      { status: 400 },
    );
  }

  const gen = await generateConversationSummary({
    supabase,
    organizationId: orgId,
    businessUnitId: buId,
    businessUnitName: context.activeUnit.name,
    prospectName: prospectRes.data?.business_name ?? "Prospect",
    summaryType: parsed.data.summaryType,
    messages,
    objections: (objectionsRes.data ?? []) as Array<{
      original_statement: string;
      objection_category: string;
      status: string;
    }>,
  });

  if (!gen.ok) {
    return NextResponse.json({ error: gen.error }, { status: gen.statusCode });
  }

  const version = (prevCountRes.count ?? 0) + 1;
  await supabase.from("conversation_summaries").insert({
    organization_id: orgId,
    business_unit_id: buId,
    conversation_id: conv.id,
    summary_type: parsed.data.summaryType,
    version,
    content: gen.summary,
    provider: gen.provider,
    model: gen.model,
    created_by: authorized.user.id,
  });

  await supabase
    .from("conversations")
    .update({ ai_summary: gen.summary.narrative })
    .eq("id", conv.id)
    .eq("organization_id", orgId);

  return NextResponse.json({
    ok: true,
    version,
    summaryType: parsed.data.summaryType,
    summary: gen.summary,
  });
}
