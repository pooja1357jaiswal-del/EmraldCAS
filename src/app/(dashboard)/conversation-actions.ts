"use server";

import { revalidatePath } from "next/cache";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { recordAndAnalyzeConversationMessage } from "@/lib/conversations/conversation-service";
import {
  conversationNoteSchema,
  conversationStatusEnum,
  createConversationMessageSchema,
  humanCorrectionSchema,
} from "@/lib/conversations/schemas";
import { extractTemplateVariables } from "@/lib/knowledge/schemas";
import { saveOutreachDraft } from "@/lib/outreach/outreach-service";
import type { OutreachChannel } from "@/lib/outreach/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ConversationActionState = {
  error?: string;
  success?: string;
};

const WRITE_ROLES: Array<
  "owner" | "admin" | "manager" | "sales" | "researcher"
> = ["owner", "admin", "manager", "sales", "researcher"];

function formValues(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

export async function recordConversationMessageAction(
  _prev: ConversationActionState,
  formData: FormData,
): Promise<ConversationActionState> {
  const parsed = createConversationMessageSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid message." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return { error: "Select an active business unit first." };
  }

  const supabase = await createSupabaseServerClient();
  const result = await recordAndAnalyzeConversationMessage({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
    conversationId: parsed.data.conversationId || undefined,
    prospectId: parsed.data.prospectId,
    contactId: parsed.data.contactId || null,
    channel: parsed.data.channel,
    direction: parsed.data.direction,
    content: parsed.data.content,
    sender: parsed.data.sender || null,
    recipient: parsed.data.recipient || null,
    providerMessageId: parsed.data.providerMessageId || null,
    actorId: authorized.user.id,
    runAiAnalysis: parsed.data.direction === "inbound",
  });

  if (!result.ok) return { error: result.error };

  revalidatePath("/conversations");
  if (result.duplicate) {
    return { success: "Duplicate message ignored (provider message ID already recorded)." };
  }
  return {
    success: result.analysisCompleted
      ? "Message recorded and AI analysis completed."
      : parsed.data.direction === "inbound"
        ? `Inbound message recorded${result.analysisError ? ` (AI analysis skipped: ${result.analysisError})` : "."}`
        : "Outbound message record saved.",
  };
}

export async function addConversationNoteAction(
  _prev: ConversationActionState,
  formData: FormData,
): Promise<ConversationActionState> {
  const parsed = conversationNoteSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid note." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("conversation_notes").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    conversation_id: parsed.data.conversationId,
    author_id: authorized.user.id,
    note: parsed.data.note,
  });

  if (error) return { error: "Could not save internal note." };
  revalidatePath("/conversations");
  return { success: "Internal note added." };
}

export async function saveAiCorrectionAction(
  _prev: ConversationActionState,
  formData: FormData,
): Promise<ConversationActionState> {
  const parsed = humanCorrectionSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid correction." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const supabase = await createSupabaseServerClient();
  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;

  const { data: conv } = await supabase
    .from("conversations")
    .select("id, intent, sentiment, lead_temperature")
    .eq("id", parsed.data.conversationId)
    .eq("organization_id", orgId)
    .eq("business_unit_id", buId)
    .maybeSingle();

  if (!conv) return { error: "Conversation not found." };

  let originalOutput: Record<string, unknown> = {
    intent: conv.intent,
    sentiment: conv.sentiment,
    lead_temperature: conv.lead_temperature,
  };
  if (parsed.data.analysisId) {
    const { data: existingAnalysis } = await supabase
      .from("conversation_ai_analysis")
      .select("intent, sentiment, lead_temperature, urgency, confidence")
      .eq("id", parsed.data.analysisId)
      .eq("organization_id", orgId)
      .maybeSingle();
    if (existingAnalysis) originalOutput = existingAnalysis;
  }

  const { error } = await supabase.from("conversation_ai_corrections").insert({
    organization_id: orgId,
    business_unit_id: buId,
    conversation_id: conv.id,
    analysis_id: parsed.data.analysisId || null,
    original_ai_output: originalOutput,
    corrected_intent: parsed.data.correctedIntent || null,
    corrected_sentiment: parsed.data.correctedSentiment || null,
    corrected_temperature: parsed.data.correctedTemperature || null,
    corrected_objection_category:
      parsed.data.correctedObjectionCategory || null,
    correction_reason: parsed.data.correctionReason || null,
    corrected_by: authorized.user.id,
  });

  if (error) return { error: "Could not record human correction." };

  const convPatch: Record<string, unknown> = {
    requires_human_review: false,
    updated_by: authorized.user.id,
  };
  if (parsed.data.correctedIntent) convPatch.intent = parsed.data.correctedIntent;
  if (parsed.data.correctedSentiment)
    convPatch.sentiment = parsed.data.correctedSentiment;
  if (parsed.data.correctedTemperature)
    convPatch.lead_temperature = parsed.data.correctedTemperature;

  await supabase
    .from("conversations")
    .update(convPatch)
    .eq("id", conv.id)
    .eq("organization_id", orgId);

  revalidatePath("/conversations");
  return { success: "Human correction saved to auditable feedback dataset." };
}

export async function updateConversationStatusAction(input: {
  conversationId: string;
  status: string;
}): Promise<ConversationActionState> {
  const parsedStatus = conversationStatusEnum.safeParse(input.status);
  if (!parsedStatus.success) return { error: "Invalid status." };

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("conversations")
    .update({
      status: parsedStatus.data,
      ...(parsedStatus.data !== "unread" ? { unread_count: 0 } : {}),
      updated_by: authorized.user.id,
    })
    .eq("id", input.conversationId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: "Could not update conversation status." };
  revalidatePath("/conversations");
  return { success: `Conversation marked ${parsedStatus.data}.` };
}

export async function updateObjectionStatusAction(input: {
  objectionId: string;
  status: "open" | "addressed" | "dismissed";
}): Promise<ConversationActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("conversation_objections")
    .update({
      status: input.status,
      resolved_by: input.status !== "open" ? authorized.user.id : null,
      resolved_at: input.status !== "open" ? new Date().toISOString() : null,
    })
    .eq("id", input.objectionId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: "Could not update objection status." };
  revalidatePath("/conversations");
  return { success: `Objection marked ${input.status}.` };
}

export async function submitReplyDraftForApprovalAction(input: {
  conversationId: string;
  subject?: string;
  body: string;
}): Promise<ConversationActionState> {
  if (!input.body.trim()) return { error: "Reply content cannot be empty." };

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const supabase = await createSupabaseServerClient();
  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;

  const { data: conv } = await supabase
    .from("conversations")
    .select("id, prospect_id, contact_id, channel")
    .eq("id", input.conversationId)
    .eq("organization_id", orgId)
    .eq("business_unit_id", buId)
    .maybeSingle();

  if (!conv) return { error: "Conversation not found." };

  const saved = await saveOutreachDraft({
    supabase,
    organizationId: orgId,
    businessUnitId: buId,
    userId: authorized.user.id,
    prospectId: conv.prospect_id,
    contactId: conv.contact_id,
    channel: conv.channel as OutreachChannel,
    subject: input.subject || null,
    body: input.body,
    tone: "consultative",
  });

  if (!saved.ok) return { error: saved.error };

  // Move draft directly to pending_approval in Step 14's Approval Queue
  await supabase
    .from("outreach_messages")
    .update({ status: "pending_approval", conversation_status: "awaiting_approval" })
    .eq("id", saved.messageId)
    .eq("organization_id", orgId);

  revalidatePath("/conversations");
  revalidatePath("/outreach");
  return {
    success:
      "Reply saved to Outreach Approval Queue. It will not be sent until explicitly approved.",
  };
}

export async function saveReplyAsTemplateAction(input: {
  title: string;
  channel: OutreachChannel;
  body: string;
}): Promise<ConversationActionState> {
  if (!input.title.trim() || !input.body.trim()) {
    return { error: "Title and reply text are required." };
  }
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }
  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("sales_templates").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    title: input.title.trim(),
    channel: input.channel === "voice" ? "call" : input.channel,
    four_cs_stage: "conversation",
    template_text: input.body,
    variables: extractTemplateVariables(input.body),
    source_reference: "Saved from Conversation Intelligence",
    status: "draft",
    created_by: authorized.user.id,
    updated_by: authorized.user.id,
  });

  if (error) return { error: "Could not save reply as template." };
  revalidatePath("/knowledge");
  revalidatePath("/outreach");
  return { success: "Saved as draft template in Knowledge Base." };
}
