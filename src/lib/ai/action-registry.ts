import type { SupabaseClient } from "@supabase/supabase-js";
import { saveOutreachDraft } from "../outreach/outreach-service";
import type { OutreachChannel } from "../outreach/types";
import { executeAiActionSchema } from "./schemas";

/**
 * Server-side allowlisted AI Action Executor.
 * Never allows raw LLM output to run arbitrary DB mutations, financial changes,
 * refunds, or unapproved outbound sends.
 */
export async function executeAllowlistedAiAction(params: {
  supabase: SupabaseClient;
  organizationId: string;
  userId: string;
  rawInput: unknown;
}): Promise<
  | { ok: true; duplicate?: boolean; message: string; resultId?: string }
  | { ok: false; statusCode: number; error: string }
> {
  const parsed = executeAiActionSchema.safeParse(params.rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      statusCode: 400,
      error: parsed.error.issues[0]?.message ?? "Invalid AI action request.",
    };
  }

  const { actionName, businessProfileId, prospectId, idempotencyKey, payload } =
    parsed.data;

  // Idempotency check
  const { data: existingExec } = await params.supabase
    .from("ai_action_executions")
    .select("id, status, result")
    .eq("organization_id", params.organizationId)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();

  if (existingExec) {
    return {
      ok: true,
      duplicate: true,
      message: "Action already executed (idempotent replay).",
    };
  }

  // Verify prospect belongs to org + business profile
  const { data: prospect } = await params.supabase
    .from("prospects")
    .select("id, business_name")
    .eq("id", prospectId)
    .eq("organization_id", params.organizationId)
    .eq("business_unit_id", businessProfileId)
    .maybeSingle();

  if (!prospect) {
    return {
      ok: false,
      statusCode: 404,
      error: "Prospect not found in the selected business profile.",
    };
  }

  let resultId: string | undefined;
  let message = "Action executed.";

  if (actionName === "create_crm_note") {
    const { data, error } = await params.supabase
      .from("activities")
      .insert({
        organization_id: params.organizationId,
        business_unit_id: businessProfileId,
        prospect_id: prospectId,
        activity_type: "note",
        title: payload.title || "AI Assistant Note",
        description: payload.body || "Prepared via AI Sales Assistant.",
        performed_by: params.userId,
      })
      .select("id")
      .single();

    if (error) return { ok: false, statusCode: 500, error: error.message };
    resultId = data?.id;
    message = "CRM note saved to prospect activity timeline.";
  } else if (actionName === "create_follow_up_task") {
    const { data, error } = await params.supabase
      .from("follow_up_tasks")
      .insert({
        organization_id: params.organizationId,
        business_unit_id: businessProfileId,
        prospect_id: prospectId,
        assigned_to: params.userId,
        title: payload.title || `Follow up: ${prospect.business_name}`,
        description: payload.body || null,
        channel: payload.channel || "email",
        priority: "medium",
        status: "pending",
        scheduled_for: new Date(Date.now() + 86_400_000).toISOString(),
        timezone: "UTC",
        created_by: params.userId,
      })
      .select("id")
      .single();

    if (error) return { ok: false, statusCode: 500, error: error.message };
    resultId = data?.id;
    message = "Follow-up task created.";
  } else if (actionName === "create_outreach_draft") {
    const channel: OutreachChannel =
      payload.channel === "whatsapp" ||
      payload.channel === "linkedin" ||
      payload.channel === "instagram" ||
      payload.channel === "voice"
        ? payload.channel
        : "email";

    const draft = await saveOutreachDraft({
      supabase: params.supabase,
      organizationId: params.organizationId,
      businessUnitId: businessProfileId,
      userId: params.userId,
      prospectId,
      channel,
      subject: payload.subject || (channel === "email" ? `Following up — ${prospect.business_name}` : null),
      body: payload.body || "Draft prepared by AI Sales Assistant.",
      tone: "professional",
    });

    if (!draft.ok) return { ok: false, statusCode: draft.statusCode, error: draft.error };
    resultId = draft.messageId;
    message = "Outreach draft saved to Step 14 Approval Queue (never auto-sent).";
  } else if (actionName === "create_meeting_draft") {
    const startAt = payload.startAt || new Date(Date.now() + 2 * 86_400_000).toISOString();
    const endAt =
      payload.endAt ||
      new Date(new Date(startAt).getTime() + 1_800_000).toISOString();

    const { data, error } = await params.supabase
      .from("meetings")
      .insert({
        organization_id: params.organizationId,
        business_unit_id: businessProfileId,
        prospect_id: prospectId,
        assigned_salesperson: params.userId,
        title: payload.title || `Discovery Call: ${prospect.business_name}`,
        meeting_type: "discovery",
        description: payload.body || null,
        start_at: startAt,
        end_at: endAt,
        timezone: "UTC",
        meeting_provider: "internal",
        status: "proposed",
        priority: "medium",
        created_by: params.userId,
      })
      .select("id")
      .single();

    if (error) return { ok: false, statusCode: 500, error: error.message };
    resultId = data?.id;
    message = "Proposed meeting draft created.";
  } else if (actionName === "update_prospect_qualification") {
    if (!payload.qualificationStatus) {
      return { ok: false, statusCode: 400, error: "qualificationStatus is required." };
    }
    const { error } = await params.supabase
      .from("prospects")
      .update({ qualification_status: payload.qualificationStatus })
      .eq("id", prospectId)
      .eq("organization_id", params.organizationId)
      .eq("business_unit_id", businessProfileId);

    if (error) return { ok: false, statusCode: 500, error: error.message };
    resultId = prospectId;
    message = `Prospect qualification updated to ${payload.qualificationStatus}.`;
  }

  await params.supabase.from("ai_action_executions").insert({
    organization_id: params.organizationId,
    business_unit_id: businessProfileId,
    action_name: actionName,
    target_id: resultId ?? prospectId,
    idempotency_key: idempotencyKey,
    payload: payload as Record<string, unknown>,
    status: "executed",
    result: { resultId, message },
    approved_by: params.userId,
  });

  return { ok: true, message, resultId };
}
