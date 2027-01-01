import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { generateConversationReplyOptions } from "@/lib/conversations/ai-engine";
import { generateReplyRequestSchema } from "@/lib/conversations/schemas";
import type { OutreachChannel } from "@/lib/outreach/types";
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
  const parsed = generateReplyRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid reply request." },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;

  const { data: conv } = await supabase
    .from("conversations")
    .select("id, prospect_id, channel")
    .eq("id", parsed.data.conversationId)
    .eq("organization_id", orgId)
    .eq("business_unit_id", buId)
    .maybeSingle();

  if (!conv) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }

  const [prospectRes, messagesRes, objectionsRes] = await Promise.all([
    supabase
      .from("prospects")
      .select("id, business_name, industry, lead_score")
      .eq("id", conv.prospect_id)
      .eq("organization_id", orgId)
      .maybeSingle(),
    supabase
      .from("conversation_messages")
      .select("direction, content")
      .eq("conversation_id", conv.id)
      .eq("organization_id", orgId)
      .order("sent_or_received_at", { ascending: true })
      .limit(20),
    supabase
      .from("conversation_objections")
      .select("original_statement, objection_category")
      .eq("conversation_id", conv.id)
      .eq("organization_id", orgId)
      .eq("status", "open"),
  ]);

  if (!prospectRes.data) {
    return NextResponse.json({ error: "Prospect not found." }, { status: 404 });
  }

  const result = await generateConversationReplyOptions({
    supabase,
    organizationId: orgId,
    businessUnit: {
      id: context.activeUnit.id,
      name: context.activeUnit.name,
      slug: context.activeUnit.slug,
      industry: context.activeUnit.industry,
    },
    prospect: prospectRes.data,
    channel: conv.channel as OutreachChannel,
    history: (messagesRes.data ?? []) as Array<{ direction: string; content: string }>,
    openObjections: (objectionsRes.data ?? []) as Array<{
      original_statement: string;
      objection_category: string;
    }>,
    style: parsed.data.style,
    mode: parsed.data.mode,
    existingDraft: parsed.data.existingDraft,
    customInstructions: parsed.data.customInstructions,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.statusCode });
  }

  return NextResponse.json(result);
}
