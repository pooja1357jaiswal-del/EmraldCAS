import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { assistantRequestSchema } from "@/lib/knowledge/schemas";
import { runSalesAssistantRag } from "@/lib/knowledge/rag-service";

export async function POST(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return NextResponse.json(
      { error: "Active business unit required." },
      { status: 400 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = assistantRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid question." },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const result = await runSalesAssistantRag({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessUnit: {
      id: context.activeUnit.id,
      name: context.activeUnit.name,
      slug: context.activeUnit.slug,
      industry: context.activeUnit.industry,
      description: context.activeUnit.description,
    },
    userId: authorized.user.id,
    question: parsed.data.question,
    prospectId: parsed.data.prospectId || undefined,
    conversationId: parsed.data.conversationId || undefined,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error,
        retrievalMode: result.retrievalMode,
        retrievedKnowledge: result.retrievedCitations ?? [],
      },
      { status: result.statusCode },
    );
  }

  return NextResponse.json(result.data);
}

export async function GET(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return NextResponse.json(
      { error: "Active business unit required." },
      { status: 400 },
    );
  }

  const conversationId = request.nextUrl.searchParams.get("conversationId");
  const supabase = await createSupabaseServerClient();

  if (conversationId) {
    const { data: messages, error } = await supabase
      .from("ai_messages")
      .select("id, role, content, citations, provider, model, input_tokens, output_tokens, embedding_tokens, estimated_cost_usd, retrieval_mode, created_at")
      .eq("conversation_id", conversationId)
      .eq("organization_id", authorized.membership.organization_id)
      .order("created_at", { ascending: true });

    if (error) {
      return NextResponse.json(
        { error: "Conversation messages could not be loaded." },
        { status: 500 },
      );
    }
    return NextResponse.json({ messages: messages ?? [] });
  }

  const { data: conversations, error } = await supabase
    .from("ai_conversations")
    .select("id, title, prospect_id, created_at, updated_at")
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .eq("created_by", authorized.user.id)
    .order("updated_at", { ascending: false })
    .limit(20);

  if (error) {
    return NextResponse.json(
      { error: "Conversations could not be loaded." },
      { status: 500 },
    );
  }
  return NextResponse.json({ conversations: conversations ?? [] });
}
