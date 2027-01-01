import type { SupabaseClient } from "@supabase/supabase-js";
import { recordAndAnalyzeConversationMessage } from "../conversations/conversation-service";
import type { OutreachChannel } from "../outreach/types";
import { classifyReplyWithAi } from "./ai-generator";
import { createFollowUpNotification } from "./notifications-service";
import type { ReplyClassification } from "./types";

export async function stopSequencesForProspect(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  prospectId: string;
  reason: "stopped_reply" | "stopped_opt_out" | "stopped_converted" | "cancelled";
  note: string;
  actorId?: string | null;
  onlyIfStopCondition?: "stopOnReply" | "stopOnOptOut" | "stopOnConversion";
}): Promise<{ stoppedEnrollments: number; cancelledTasks: number }> {
  const nowIso = new Date().toISOString();
  const { data: enrollments } = await params.supabase
    .from("follow_up_enrollments")
    .select("id, sequence_id, status")
    .eq("organization_id", params.organizationId)
    .eq("business_unit_id", params.businessUnitId)
    .eq("prospect_id", params.prospectId)
    .in("status", ["active", "paused"]);

  const activeList = (enrollments ?? []) as Array<{
    id: string;
    sequence_id: string;
    status: string;
  }>;

  if (activeList.length === 0) {
    return { stoppedEnrollments: 0, cancelledTasks: 0 };
  }

  // Check sequence stop_conditions if a specific condition flag was provided
  let targetEnrollmentIds = activeList.map((e) => e.id);
  if (params.onlyIfStopCondition) {
    const seqIds = [...new Set(activeList.map((e) => e.sequence_id))];
    const { data: sequences } = await params.supabase
      .from("follow_up_sequences")
      .select("id, stop_conditions")
      .eq("organization_id", params.organizationId)
      .in("id", seqIds);

    const stopMap = new Map(
      ((sequences ?? []) as Array<{ id: string; stop_conditions: Record<string, unknown> }>).map(
        (s) => [s.id, s.stop_conditions ?? {}],
      ),
    );

    targetEnrollmentIds = activeList
      .filter((e) => {
        const conds = stopMap.get(e.sequence_id) ?? {};
        return conds[params.onlyIfStopCondition!] !== false;
      })
      .map((e) => e.id);
  }

  if (targetEnrollmentIds.length === 0) {
    return { stoppedEnrollments: 0, cancelledTasks: 0 };
  }

  await params.supabase
    .from("follow_up_enrollments")
    .update({
      status: params.reason,
      stopped_at: nowIso,
      stop_reason: params.note,
    })
    .in("id", targetEnrollmentIds)
    .eq("organization_id", params.organizationId);

  const { data: tasksToCancel } = await params.supabase
    .from("follow_up_tasks")
    .select("id, enrollment_id")
    .eq("organization_id", params.organizationId)
    .in("enrollment_id", targetEnrollmentIds)
    .in("status", [
      "pending",
      "due",
      "overdue",
      "draft",
      "pending_approval",
      "approved",
      "scheduled",
      "paused",
    ]);

  const cancelIds = ((tasksToCancel ?? []) as Array<{ id: string; enrollment_id: string | null }>).map(
    (t) => t.id,
  );

  if (cancelIds.length > 0) {
    await params.supabase
      .from("follow_up_tasks")
      .update({
        status: "cancelled",
        outcome: params.reason,
        internal_notes: params.note,
        updated_by: params.actorId ?? null,
      })
      .in("id", cancelIds)
      .eq("organization_id", params.organizationId);

    await params.supabase.from("follow_up_execution_logs").insert(
      (tasksToCancel ?? []).map((t: { id: string; enrollment_id: string | null }) => ({
        organization_id: params.organizationId,
        business_unit_id: params.businessUnitId,
        task_id: t.id,
        enrollment_id: t.enrollment_id,
        attempt_number: 1,
        action: params.reason === "stopped_reply" ? "reply_paused" : "cancelled",
        status: "success",
        actor_id: params.actorId ?? null,
        details: { reason: params.reason, note: params.note },
      })),
    );
  }

  // Also cancel standalone unsent automated sequence tasks on opt-out
  if (params.reason === "stopped_opt_out") {
    await params.supabase
      .from("follow_up_tasks")
      .update({
        status: "cancelled",
        outcome: "opted_out",
        internal_notes: params.note,
      })
      .eq("organization_id", params.organizationId)
      .eq("prospect_id", params.prospectId)
      .in("status", [
        "pending",
        "due",
        "overdue",
        "draft",
        "pending_approval",
        "approved",
        "scheduled",
        "paused",
      ]);
  }

  return {
    stoppedEnrollments: targetEnrollmentIds.length,
    cancelledTasks: cancelIds.length,
  };
}

export async function processInboundProspectReply(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  prospectId: string;
  contactId?: string | null;
  relatedOutboundMessageId?: string | null;
  channel: OutreachChannel;
  replyText: string;
  explicitClassification?: ReplyClassification;
  useAiClassification?: boolean;
  actorId?: string | null;
}): Promise<{
  ok: true;
  inboundMessageId: string | null;
  classification: ReplyClassification;
  summary: string;
  stoppedEnrollments: number;
  cancelledTasks: number;
}> {
  const nowIso = new Date().toISOString();

  const [buRes, prospectRes] = await Promise.all([
    params.supabase
      .from("business_units")
      .select("name")
      .eq("id", params.businessUnitId)
      .maybeSingle(),
    params.supabase
      .from("prospects")
      .select("id, business_name, assigned_to")
      .eq("id", params.prospectId)
      .eq("organization_id", params.organizationId)
      .maybeSingle(),
  ]);

  let classification: ReplyClassification = params.explicitClassification ?? "unclear";
  let summary = params.replyText.slice(0, 180);
  let classifiedBy: "ai" | "human" = params.explicitClassification ? "human" : "human";

  if (!params.explicitClassification && params.useAiClassification !== false) {
    const aiResult = await classifyReplyWithAi({
      replyText: params.replyText,
      businessUnitName: buRes.data?.name ?? "EMRALD CAS",
    });
    classification = aiResult.classification;
    summary = aiResult.summary;
    classifiedBy = aiResult.classifiedBy;
  }

  // Record inbound communication on outreach_messages
  const { data: inboundMsg } = await params.supabase
    .from("outreach_messages")
    .insert({
      organization_id: params.organizationId,
      business_unit_id: params.businessUnitId,
      prospect_id: params.prospectId,
      contact_id: params.contactId ?? null,
      parent_message_id: params.relatedOutboundMessageId ?? null,
      channel: params.channel,
      direction: "inbound",
      status: "delivered",
      body: params.replyText,
      content_hash: `inbound-${Date.now()}`,
      replied_at: nowIso,
      last_message_at: nowIso,
      reply_text: params.replyText,
      reply_summary: summary,
      reply_classification: classification,
      reply_classified_by: classifiedBy,
      conversation_status: "replied",
      assigned_salesperson: prospectRes.data?.assigned_to ?? params.actorId ?? null,
      last_outcome: `reply_${classification}`,
      created_by: params.actorId ?? null,
      updated_by: params.actorId ?? null,
    })
    .select("id")
    .single();

  if (params.relatedOutboundMessageId) {
    await params.supabase
      .from("outreach_messages")
      .update({
        replied_at: nowIso,
        last_message_at: nowIso,
        reply_text: params.replyText,
        reply_summary: summary,
        reply_classification: classification,
        reply_classified_by: classifiedBy,
        conversation_status: "replied",
        last_outcome: `reply_${classification}`,
      })
      .eq("id", params.relatedOutboundMessageId)
      .eq("organization_id", params.organizationId);
  }

  // Pause incompatible pending sequences and cancel unsent automated follow-ups
  // Note: out_of_office keeps sequence paused unless handled, all genuine human replies stop automated cadence
  const stopResult = await stopSequencesForProspect({
    supabase: params.supabase,
    organizationId: params.organizationId,
    businessUnitId: params.businessUnitId,
    prospectId: params.prospectId,
    reason: "stopped_reply",
    note: `Inbound ${params.channel} reply received (${classification}): ${summary}`,
    actorId: params.actorId ?? null,
    onlyIfStopCondition: "stopOnReply",
  });

  // Record CRM activity timeline entry
  const activityType =
    params.channel === "email"
      ? "email"
      : params.channel === "whatsapp"
        ? "whatsapp"
        : params.channel === "instagram"
          ? "instagram_message"
          : params.channel === "linkedin"
            ? "linkedin_message"
            : "call";

  await params.supabase.from("activities").insert({
    organization_id: params.organizationId,
    business_unit_id: params.businessUnitId,
    prospect_id: params.prospectId,
    contact_id: params.contactId ?? null,
    activity_type: activityType,
    title: `Prospect replied via ${params.channel} (${classification})`,
    description: params.replyText.slice(0, 600),
    outcome: classification,
    metadata: {
      inboundMessageId: inboundMsg?.id ?? null,
      classification,
      classifiedBy,
    },
    performed_by: params.actorId ?? null,
    occurred_at: nowIso,
  });

  // Notify assigned salesperson (or org-wide if unassigned)
  const recipientUserId = prospectRes.data?.assigned_to ?? params.actorId ?? null;
  const businessName = prospectRes.data?.business_name ?? "Prospect";
  const notifType =
    classification === "meeting_requested"
      ? "meeting_requested"
      : classification === "interested" || classification === "wants_pricing"
        ? "interested_prospect"
        : "prospect_reply";

  await createFollowUpNotification(params.supabase, {
    organizationId: params.organizationId,
    businessUnitId: params.businessUnitId,
    recipientUserId,
    prospectId: params.prospectId,
    messageId: inboundMsg?.id ?? null,
    notificationType: notifType,
    severity:
      classification === "interested" || classification === "meeting_requested"
        ? "urgent"
        : "warning",
    title: `${businessName} replied via ${params.channel} (${classification.replaceAll("_", " ")})`,
    body: summary,
    dedupeKey: inboundMsg?.id ? `reply:${inboundMsg.id}` : null,
  });

  // If reply explicitly says not interested, mark prospect preferences or follow-up note cleanly
  if (classification === "not_interested") {
    await params.supabase
      .from("prospects")
      .update({ qualification_status: "disqualified" })
      .eq("id", params.prospectId)
      .eq("organization_id", params.organizationId);
  }

  // Mirror genuine reply into Unified Conversation Inbox & run Conversation Intelligence
  try {
    await recordAndAnalyzeConversationMessage({
      supabase: params.supabase,
      organizationId: params.organizationId,
      businessUnitId: params.businessUnitId,
      prospectId: params.prospectId,
      contactId: params.contactId ?? null,
      channel: params.channel,
      direction: "inbound",
      content: params.replyText,
      relatedOutreachMessageId: inboundMsg?.id ?? params.relatedOutboundMessageId ?? null,
      actorId: params.actorId ?? null,
      runAiAnalysis: true,
    });
  } catch {
    // Non-fatal if Step 16 conversation tables are not yet applied
  }

  return {
    ok: true,
    inboundMessageId: inboundMsg?.id ?? null,
    classification,
    summary,
    stoppedEnrollments: stopResult.stoppedEnrollments,
    cancelledTasks: stopResult.cancelledTasks,
  };
}
