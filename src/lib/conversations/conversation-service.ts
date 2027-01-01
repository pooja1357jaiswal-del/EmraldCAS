import type { SupabaseClient } from "@supabase/supabase-js";
import { createFollowUpNotification } from "../follow-ups/notifications-service";
import type { OutreachChannel } from "../outreach/types";
import { analyzeInboundConversationMessage } from "./ai-engine";

export async function getOrCreateConversation(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  prospectId: string;
  contactId?: string | null;
  channel: OutreachChannel;
  assignedSalesperson?: string | null;
  actorId?: string | null;
}): Promise<{ id: string; assigned_salesperson: string | null } | null> {
  const { data: existing } = await params.supabase
    .from("conversations")
    .select("id, assigned_salesperson")
    .eq("organization_id", params.organizationId)
    .eq("business_unit_id", params.businessUnitId)
    .eq("prospect_id", params.prospectId)
    .eq("channel", params.channel)
    .maybeSingle();

  if (existing) {
    return existing as { id: string; assigned_salesperson: string | null };
  }

  const { data: inserted, error } = await params.supabase
    .from("conversations")
    .insert({
      organization_id: params.organizationId,
      business_unit_id: params.businessUnitId,
      prospect_id: params.prospectId,
      contact_id: params.contactId ?? null,
      channel: params.channel,
      assigned_salesperson: params.assignedSalesperson ?? params.actorId ?? null,
      status: "open",
      created_by: params.actorId ?? null,
      updated_by: params.actorId ?? null,
    })
    .select("id, assigned_salesperson")
    .single();

  if (error || !inserted) {
    return null;
  }

  await params.supabase.from("conversation_events").insert({
    organization_id: params.organizationId,
    business_unit_id: params.businessUnitId,
    conversation_id: inserted.id,
    event_type: "conversation_created",
    actor_id: params.actorId ?? null,
    details: { channel: params.channel },
  });

  return inserted as { id: string; assigned_salesperson: string | null };
}

export async function recordAndAnalyzeConversationMessage(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  conversationId?: string;
  prospectId: string;
  contactId?: string | null;
  channel: OutreachChannel;
  direction: "inbound" | "outbound";
  content: string;
  sender?: string | null;
  recipient?: string | null;
  providerMessageId?: string | null;
  providerStatus?: string | null;
  relatedOutreachMessageId?: string | null;
  relatedFollowUpTaskId?: string | null;
  transcriptMetadata?: Record<string, unknown> | null;
  actorId?: string | null;
  runAiAnalysis?: boolean;
}): Promise<
  | {
      ok: true;
      duplicate: boolean;
      conversationId: string;
      messageId: string | null;
      analysisCompleted: boolean;
      analysisError?: string;
    }
  | { ok: false; statusCode: number; error: string }
> {
  // Duplicate prevention by providerMessageId within organization
  if (params.providerMessageId) {
    const { data: dup } = await params.supabase
      .from("conversation_messages")
      .select("id, conversation_id")
      .eq("organization_id", params.organizationId)
      .eq("provider_message_id", params.providerMessageId)
      .maybeSingle();
    if (dup) {
      return {
        ok: true,
        duplicate: true,
        conversationId: dup.conversation_id,
        messageId: dup.id,
        analysisCompleted: false,
      };
    }
  }

  const { data: prospect } = await params.supabase
    .from("prospects")
    .select("id, business_name, industry, lead_score, qualification_status, assigned_to")
    .eq("id", params.prospectId)
    .eq("organization_id", params.organizationId)
    .eq("business_unit_id", params.businessUnitId)
    .maybeSingle();

  if (!prospect) {
    return {
      ok: false,
      statusCode: 404,
      error: "Prospect was not found in the active business unit.",
    };
  }

  let conversationId = params.conversationId || "";
  let assignedUser = prospect.assigned_to ?? params.actorId ?? null;
  if (!conversationId) {
    const conv = await getOrCreateConversation({
      supabase: params.supabase,
      organizationId: params.organizationId,
      businessUnitId: params.businessUnitId,
      prospectId: params.prospectId,
      contactId: params.contactId,
      channel: params.channel,
      assignedSalesperson: assignedUser,
      actorId: params.actorId,
    });
    if (!conv) {
      return {
        ok: false,
        statusCode: 500,
        error: "Could not initialize conversation record.",
      };
    }
    conversationId = conv.id;
    assignedUser = conv.assigned_salesperson ?? assignedUser;
  } else {
    const { data: convCheck } = await params.supabase
      .from("conversations")
      .select("id, assigned_salesperson")
      .eq("id", conversationId)
      .eq("organization_id", params.organizationId)
      .eq("business_unit_id", params.businessUnitId)
      .maybeSingle();
    if (!convCheck) {
      return {
        ok: false,
        statusCode: 404,
        error: "Conversation not found in active organization/business unit.",
      };
    }
    assignedUser = convCheck.assigned_salesperson ?? assignedUser;
  }

  const nowIso = new Date().toISOString();
  const { data: msg, error: msgErr } = await params.supabase
    .from("conversation_messages")
    .insert({
      organization_id: params.organizationId,
      business_unit_id: params.businessUnitId,
      conversation_id: conversationId,
      direction: params.direction,
      content: params.content,
      channel: params.channel,
      sender: params.sender ?? null,
      recipient: params.recipient ?? null,
      provider_message_id: params.providerMessageId ?? null,
      provider_status: params.providerStatus ?? null,
      sent_or_received_at: nowIso,
      related_outreach_message_id: params.relatedOutreachMessageId ?? null,
      related_follow_up_task_id: params.relatedFollowUpTaskId ?? null,
      transcript_metadata: params.transcriptMetadata ?? null,
      ai_analysis_status: params.direction === "inbound" ? "pending" : "skipped",
      created_by: params.actorId ?? null,
    })
    .select("id")
    .single();

  if (msgErr || !msg) {
    return {
      ok: false,
      statusCode: 500,
      error: msgErr?.message ?? "Failed to persist conversation message.",
    };
  }

  // Update conversation timestamps & status
  const convPatch: Record<string, unknown> = {
    last_message_at: nowIso,
    updated_by: params.actorId ?? null,
  };
  if (params.direction === "inbound") {
    convPatch.last_inbound_at = nowIso;
    convPatch.status = "unread";
    const { data: curConv } = await params.supabase
      .from("conversations")
      .select("unread_count")
      .eq("id", conversationId)
      .maybeSingle();
    convPatch.unread_count = Number(curConv?.unread_count ?? 0) + 1;
  } else {
    convPatch.last_outbound_at = nowIso;
    convPatch.status = "waiting_for_response";
    convPatch.unread_count = 0;
  }
  await params.supabase
    .from("conversations")
    .update(convPatch)
    .eq("id", conversationId)
    .eq("organization_id", params.organizationId);

  if (params.direction !== "inbound" || params.runAiAnalysis === false) {
    return {
      ok: true,
      duplicate: false,
      conversationId,
      messageId: msg.id,
      analysisCompleted: false,
    };
  }

  // Run AI analysis on inbound message
  const analysisOutcome = await runAnalysisForExistingMessage({
    supabase: params.supabase,
    organizationId: params.organizationId,
    businessUnitId: params.businessUnitId,
    conversationId,
    messageId: msg.id,
    prospect,
    assignedUser,
  });

  return {
    ok: true,
    duplicate: false,
    conversationId,
    messageId: msg.id,
    analysisCompleted: analysisOutcome.ok,
    analysisError: analysisOutcome.ok ? undefined : analysisOutcome.error,
  };
}

export async function runAnalysisForExistingMessage(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  conversationId: string;
  messageId: string;
  prospect?: {
    id: string;
    business_name: string;
    industry: string | null;
    lead_score: number;
    qualification_status: string;
  };
  assignedUser?: string | null;
}): Promise<{ ok: true; analysisId: string } | { ok: false; error: string }> {
  const [buRes, msgRes, historyRes] = await Promise.all([
    params.supabase
      .from("business_units")
      .select("id, name, slug, industry")
      .eq("id", params.businessUnitId)
      .maybeSingle(),
    params.supabase
      .from("conversation_messages")
      .select("id, content, channel")
      .eq("id", params.messageId)
      .eq("organization_id", params.organizationId)
      .maybeSingle(),
    params.supabase
      .from("conversation_messages")
      .select("direction, content")
      .eq("conversation_id", params.conversationId)
      .eq("organization_id", params.organizationId)
      .order("sent_or_received_at", { ascending: true })
      .limit(12),
  ]);

  if (!buRes.data || !msgRes.data) {
    return { ok: false, error: "Business unit or message not found." };
  }

  let prospect = params.prospect;
  if (!prospect) {
    const { data: conv } = await params.supabase
      .from("conversations")
      .select("prospect_id, assigned_salesperson")
      .eq("id", params.conversationId)
      .maybeSingle();
    if (!conv) return { ok: false, error: "Conversation not found." };
    const { data: p } = await params.supabase
      .from("prospects")
      .select("id, business_name, industry, lead_score, qualification_status")
      .eq("id", conv.prospect_id)
      .maybeSingle();
    if (!p) return { ok: false, error: "Prospect not found." };
    prospect = p;
  }

  const aiResult = await analyzeInboundConversationMessage({
    supabase: params.supabase,
    organizationId: params.organizationId,
    businessUnit: buRes.data,
    prospect,
    messageContent: msgRes.data.content,
    channel: msgRes.data.channel as OutreachChannel,
    recentHistory: (historyRes.data ?? []) as Array<{
      direction: string;
      content: string;
    }>,
  });

  if (!aiResult.ok) {
    await params.supabase
      .from("conversation_messages")
      .update({ ai_analysis_status: "failed" })
      .eq("id", params.messageId)
      .eq("organization_id", params.organizationId);
    return { ok: false, error: aiResult.error };
  }

  const a = aiResult.analysis;
  const { data: savedAnalysis } = await params.supabase
    .from("conversation_ai_analysis")
    .insert({
      organization_id: params.organizationId,
      business_unit_id: params.businessUnitId,
      conversation_id: params.conversationId,
      message_id: params.messageId,
      intent: a.intent,
      sentiment: a.sentiment,
      lead_temperature: a.leadTemperature,
      lead_temperature_reason: a.leadTemperatureReason,
      urgency: a.urgency,
      extracted_info: a.extractedInfo,
      confidence: a.confidence,
      confidence_explanation: a.confidenceExplanation,
      requires_human_review: a.requiresHumanReview,
      next_best_action: a.nextBestAction,
      provider: aiResult.provider,
      model: aiResult.model,
      prompt_injection_flagged: aiResult.promptInjectionFlagged,
    })
    .select("id")
    .single();

  // Persist detected objections
  if (a.objections.length > 0) {
    await params.supabase.from("conversation_objections").insert(
      a.objections.map((obj) => ({
        organization_id: params.organizationId,
        business_unit_id: params.businessUnitId,
        conversation_id: params.conversationId,
        message_id: params.messageId,
        prospect_id: prospect!.id,
        original_statement: obj.originalStatement,
        objection_category: obj.category,
        underlying_concern_hypothesis: obj.underlyingConcernHypothesis,
        confidence: obj.confidence,
        recommended_strategy: obj.recommendedStrategy,
        suggested_reply: obj.suggestedReply,
        alternative_reply: obj.alternativeReply,
        follow_up_question: obj.followUpQuestion,
        suggested_next_action: obj.suggestedNextAction,
        knowledge_citations: aiResult.knowledgeCitations,
        status: "open",
      })),
    );
  }

  // Update message & conversation metadata (NEVER overwrite message content!)
  await params.supabase
    .from("conversation_messages")
    .update({
      ai_analysis_status: "completed",
      message_classification: a.intent,
    })
    .eq("id", params.messageId)
    .eq("organization_id", params.organizationId);

  const isMeetingReq = a.intent === "wants_meeting" || a.intent === "wants_demo";
  const nextConvStatus =
    a.intent === "not_interested"
      ? "closed"
      : a.requiresHumanReview || a.objections.length > 0 || isMeetingReq
        ? "follow_up_required"
        : "open";

  await params.supabase
    .from("conversations")
    .update({
      intent: a.intent,
      sentiment: a.sentiment,
      lead_temperature: a.leadTemperature,
      urgency: a.urgency,
      priority: a.nextBestAction.priority,
      status: nextConvStatus,
      has_open_objection: a.objections.length > 0,
      meeting_requested: isMeetingReq,
      requires_human_review: a.requiresHumanReview,
      next_recommended_action: a.nextBestAction.action,
      next_action_reason: a.nextBestAction.reason,
      next_action_priority: a.nextBestAction.priority,
      next_action_timing: a.nextBestAction.suggestedTiming,
      next_action_confidence: a.nextBestAction.confidence,
    })
    .eq("id", params.conversationId)
    .eq("organization_id", params.organizationId);

  // Trigger deduplicated internal notifications
  const notifyUser = params.assignedUser ?? null;
  if (a.leadTemperature === "hot") {
    await createFollowUpNotification(params.supabase, {
      organizationId: params.organizationId,
      businessUnitId: params.businessUnitId,
      recipientUserId: notifyUser,
      prospectId: prospect.id,
      notificationType: "hot_prospect",
      severity: "urgent",
      title: `Hot prospect detected: ${prospect.business_name}`,
      body: a.leadTemperatureReason,
      dedupeKey: `hot:${params.messageId}`,
    });
  }
  if (isMeetingReq) {
    await createFollowUpNotification(params.supabase, {
      organizationId: params.organizationId,
      businessUnitId: params.businessUnitId,
      recipientUserId: notifyUser,
      prospectId: prospect.id,
      notificationType: "meeting_requested",
      severity: "urgent",
      title: `Meeting/demo requested: ${prospect.business_name}`,
      body: a.nextBestAction.reason,
      dedupeKey: `meeting:${params.messageId}`,
    });
  }
  if (a.intent === "wants_pricing") {
    await createFollowUpNotification(params.supabase, {
      organizationId: params.organizationId,
      businessUnitId: params.businessUnitId,
      recipientUserId: notifyUser,
      prospectId: prospect.id,
      notificationType: "pricing_requested",
      severity: "warning",
      title: `Pricing requested: ${prospect.business_name}`,
      body: a.confidenceExplanation,
      dedupeKey: `pricing:${params.messageId}`,
    });
  }
  if (a.objections.length > 0) {
    await createFollowUpNotification(params.supabase, {
      organizationId: params.organizationId,
      businessUnitId: params.businessUnitId,
      recipientUserId: notifyUser,
      prospectId: prospect.id,
      notificationType: "objection_detected",
      severity: "warning",
      title: `Objection detected (${a.objections[0].category.replaceAll("_", " ")}): ${prospect.business_name}`,
      body: a.objections[0].originalStatement,
      dedupeKey: `objection:${params.messageId}`,
    });
  }
  if (a.sentiment === "negative") {
    await createFollowUpNotification(params.supabase, {
      organizationId: params.organizationId,
      businessUnitId: params.businessUnitId,
      recipientUserId: notifyUser,
      prospectId: prospect.id,
      notificationType: "negative_reply",
      severity: "warning",
      title: `Negative reply received: ${prospect.business_name}`,
      body: a.confidenceExplanation,
      dedupeKey: `negative:${params.messageId}`,
    });
  }
  if (a.requiresHumanReview || aiResult.promptInjectionFlagged) {
    await createFollowUpNotification(params.supabase, {
      organizationId: params.organizationId,
      businessUnitId: params.businessUnitId,
      recipientUserId: notifyUser,
      prospectId: prospect.id,
      notificationType: "ai_review_required",
      severity: "warning",
      title: `AI analysis needs human review: ${prospect.business_name}`,
      body: aiResult.promptInjectionFlagged
        ? "Potential prompt-injection phrasing detected in inbound message."
        : a.confidenceExplanation,
      dedupeKey: `review:${params.messageId}`,
    });
  }
  if (prospect.lead_score >= 80) {
    await createFollowUpNotification(params.supabase, {
      organizationId: params.organizationId,
      businessUnitId: params.businessUnitId,
      recipientUserId: notifyUser,
      prospectId: prospect.id,
      notificationType: "high_value_attention",
      severity: "info",
      title: `High-value prospect replied (Score ${prospect.lead_score}): ${prospect.business_name}`,
      dedupeKey: `hv:${params.messageId}`,
    });
  }

  return { ok: true, analysisId: savedAnalysis?.id ?? "" };
}
