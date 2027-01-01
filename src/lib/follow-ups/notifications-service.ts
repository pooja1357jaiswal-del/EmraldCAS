import type { SupabaseClient } from "@supabase/supabase-js";

export type FollowUpNotificationType =
  | "due_today"
  | "overdue"
  | "prospect_reply"
  | "interested_prospect"
  | "meeting_requested"
  | "follow_up_failed"
  | "approval_required"
  | "sequence_completed"
  | "hot_prospect"
  | "pricing_requested"
  | "objection_detected"
  | "negative_reply"
  | "high_value_attention"
  | "unanswered_conversation"
  | "ai_review_required"
  | "meeting_booking_request"
  | "meeting_confirmed"
  | "meeting_rescheduled"
  | "meeting_cancelled"
  | "meeting_upcoming"
  | "meeting_no_show"
  | "meeting_notes_required"
  | "meeting_follow_up_required"
  | "deal_won"
  | "deal_lost"
  | "proposal_approval_required"
  | "proposal_accepted"
  | "proposal_rejected"
  | "discount_approval_required"
  | "invoice_issued"
  | "payment_received"
  | "payment_failed"
  | "invoice_overdue"
  | "client_converted"
  | "onboarding_task_due";

export async function createFollowUpNotification(
  supabase: SupabaseClient,
  params: {
    organizationId: string;
    businessUnitId: string;
    recipientUserId?: string | null;
    prospectId?: string | null;
    taskId?: string | null;
    enrollmentId?: string | null;
    messageId?: string | null;
    notificationType: FollowUpNotificationType;
    title: string;
    body?: string | null;
    severity?: "info" | "warning" | "urgent";
    dedupeKey?: string | null;
  },
) {
  if (params.dedupeKey) {
    const { data: existing } = await supabase
      .from("follow_up_notifications")
      .select("id")
      .eq("organization_id", params.organizationId)
      .eq("dedupe_key", params.dedupeKey)
      .maybeSingle();
    if (existing) return;
  }

  const { error } = await supabase.from("follow_up_notifications").insert({
    organization_id: params.organizationId,
    business_unit_id: params.businessUnitId,
    recipient_user_id: params.recipientUserId ?? null,
    prospect_id: params.prospectId ?? null,
    task_id: params.taskId ?? null,
    enrollment_id: params.enrollmentId ?? null,
    message_id: params.messageId ?? null,
    notification_type: params.notificationType,
    title: params.title,
    body: params.body ?? null,
    severity: params.severity ?? "info",
    dedupe_key: params.dedupeKey ?? null,
  });

  if (error && error.code !== "23505") {
    console.warn("[follow-up-notifications] Notification insert skipped", {
      code: error.code,
      message: error.message,
      type: params.notificationType,
    });
  }
}
