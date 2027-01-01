import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { runAnalysisForExistingMessage } from "@/lib/conversations/conversation-service";
import { analyzeMessageRequestSchema } from "@/lib/conversations/schemas";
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
  const parsed = analyzeMessageRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payload." },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
  let messageId = parsed.data.messageId;
  if (!messageId) {
    const { data: latestInbound } = await supabase
      .from("conversation_messages")
      .select("id")
      .eq("conversation_id", parsed.data.conversationId)
      .eq("organization_id", authorized.membership.organization_id)
      .eq("direction", "inbound")
      .order("sent_or_received_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    messageId = latestInbound?.id;
  }

  if (!messageId) {
    return NextResponse.json(
      { error: "No inbound message found to analyze in this conversation." },
      { status: 404 },
    );
  }

  const result = await runAnalysisForExistingMessage({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
    conversationId: parsed.data.conversationId,
    messageId,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 502 });
  }

  return NextResponse.json({ ok: true, analysisId: result.analysisId });
}
