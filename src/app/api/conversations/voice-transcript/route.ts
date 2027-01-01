import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { recordAndAnalyzeConversationMessage } from "@/lib/conversations/conversation-service";
import { voiceTranscriptRequestSchema } from "@/lib/conversations/schemas";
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
  const parsed = voiceTranscriptRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid transcript payload." },
      { status: 400 },
    );
  }

  if (!parsed.data.recordingConsentConfirmed) {
    return NextResponse.json(
      {
        error:
          "Recording and transcription consent must be confirmed before storing a call transcript.",
      },
      { status: 422 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const result = await recordAndAnalyzeConversationMessage({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
    prospectId: parsed.data.prospectId,
    contactId: parsed.data.contactId || null,
    channel: "voice",
    direction: "inbound",
    content: parsed.data.transcript,
    providerMessageId: parsed.data.providerCallId || null,
    transcriptMetadata: {
      recordingConsentConfirmed: true,
      durationSeconds: parsed.data.durationSeconds ?? null,
      speakers: parsed.data.speakers ?? [],
      recordedAt: new Date().toISOString(),
    },
    actorId: authorized.user.id,
    runAiAnalysis: true,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.statusCode },
    );
  }

  await supabase.from("activities").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    prospect_id: parsed.data.prospectId,
    contact_id: parsed.data.contactId || null,
    activity_type: "call",
    title: "Voice call transcript recorded",
    description: parsed.data.transcript.slice(0, 500),
    metadata: {
      conversationId: result.conversationId,
      messageId: result.messageId,
      durationSeconds: parsed.data.durationSeconds ?? null,
    },
    performed_by: authorized.user.id,
  });

  return NextResponse.json(result, { status: 201 });
}
