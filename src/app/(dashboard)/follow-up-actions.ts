"use server";

import { revalidatePath } from "next/cache";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createFollowUpNotification } from "@/lib/follow-ups/notifications-service";
import { processInboundProspectReply } from "@/lib/follow-ups/reply-service";
import { runFollowUpScheduler } from "@/lib/follow-ups/scheduler-service";
import {
  createFollowUpTaskSchema,
  createSequenceSchema,
  enrollProspectSchema,
  holidaySchema,
  recordReplySchema,
} from "@/lib/follow-ups/schemas";
import {
  enrollProspectInSequence,
  pauseOrResumeEnrollment,
} from "@/lib/follow-ups/sequence-service";
import { getStarterSequencesForBusinessUnit } from "@/lib/follow-ups/types";
import { processApprovalDecisions } from "@/lib/outreach/approval-service";
import { saveOutreachDraft } from "@/lib/outreach/outreach-service";
import type { OutreachChannel, VoiceScript } from "@/lib/outreach/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type FollowUpActionState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string[]>;
};

const WRITE_ROLES: Array<
  "owner" | "admin" | "manager" | "sales" | "researcher"
> = ["owner", "admin", "manager", "sales", "researcher"];
const ADMIN_ROLES: Array<"owner" | "admin" | "manager"> = [
  "owner",
  "admin",
  "manager",
];

function formValues(formData: FormData) {
  const raw = Object.fromEntries(formData.entries());
  return {
    ...raw,
    respectBusinessDays:
      raw.respectBusinessDays === "on" || raw.respectBusinessDays === "true",
    stopOnReply: raw.stopOnReply === "on" || raw.stopOnReply === "true",
    stopOnOptOut: raw.stopOnOptOut === "on" || raw.stopOnOptOut === "true",
    stopOnConversion:
      raw.stopOnConversion === "on" || raw.stopOnConversion === "true",
    stopOnMeetingBooked:
      raw.stopOnMeetingBooked === "on" || raw.stopOnMeetingBooked === "true",
  };
}

export async function saveFollowUpTaskAction(
  _prev: FollowUpActionState,
  formData: FormData,
): Promise<FollowUpActionState> {
  const raw = formValues(formData) as Record<string, unknown>;
  let voiceScript: VoiceScript | null = null;
  if (typeof raw.voiceScriptJson === "string" && raw.voiceScriptJson.trim()) {
    try {
      voiceScript = JSON.parse(raw.voiceScriptJson) as VoiceScript;
    } catch {
      return { error: "Invalid voice script JSON." };
    }
  }

  const parsed = createFollowUpTaskSchema.safeParse({
    ...raw,
    voiceScript,
  });
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      error: parsed.error.issues[0]?.message,
    };
  }

  const schedDate = new Date(parsed.data.scheduledAt);
  if (Number.isNaN(schedDate.getTime())) {
    return { error: "Enter a valid scheduled date and time." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required to create follow-ups." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return { error: "Select an active business unit first." };
  }

  const supabase = await createSupabaseServerClient();
  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;

  let outreachMessageId: string | null = null;
  if (parsed.data.generatedDraft?.trim()) {
    let existingMsgId: string | undefined;
    if (parsed.data.taskId) {
      const { data: existingTask } = await supabase
        .from("follow_up_tasks")
        .select("outreach_message_id")
        .eq("id", parsed.data.taskId)
        .eq("organization_id", orgId)
        .maybeSingle();
      existingMsgId = existingTask?.outreach_message_id ?? undefined;
    }

    const savedDraft = await saveOutreachDraft({
      supabase,
      organizationId: orgId,
      businessUnitId: buId,
      userId: authorized.user.id,
      messageId: existingMsgId,
      prospectId: parsed.data.prospectId,
      contactId: parsed.data.contactId || null,
      campaignId: parsed.data.campaignId || null,
      parentMessageId: parsed.data.relatedMessageId || null,
      channel: parsed.data.channel,
      subject: parsed.data.generatedSubject || null,
      body: parsed.data.generatedDraft,
      tone: "consultative",
      voiceScript,
      nextFollowUpAt: schedDate.toISOString(),
    });
    if (!savedDraft.ok) {
      return { error: savedDraft.error };
    }
    outreachMessageId = savedDraft.messageId;
  }

  if (parsed.data.taskId) {
    const { error } = await supabase
      .from("follow_up_tasks")
      .update({
        contact_id: parsed.data.contactId || null,
        assigned_salesperson:
          parsed.data.assignedSalesperson || authorized.user.id,
        title: parsed.data.title,
        description: parsed.data.description || null,
        objective: parsed.data.objective || null,
        channel: parsed.data.channel,
        approach: parsed.data.approach,
        scheduled_at: schedDate.toISOString(),
        timezone: parsed.data.timezone,
        priority: parsed.data.priority,
        generated_subject: parsed.data.generatedSubject || null,
        generated_draft: parsed.data.generatedDraft || null,
        voice_script: voiceScript,
        internal_notes: parsed.data.internalNotes || null,
        ...(outreachMessageId ? { outreach_message_id: outreachMessageId } : {}),
        updated_by: authorized.user.id,
      })
      .eq("id", parsed.data.taskId)
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId);

    if (error) return { error: "Could not update follow-up task." };

    revalidatePath("/follow-ups");
    return { success: "Follow-up updated." };
  }

  const { data: task, error } = await supabase
    .from("follow_up_tasks")
    .insert({
      organization_id: orgId,
      business_unit_id: buId,
      prospect_id: parsed.data.prospectId,
      contact_id: parsed.data.contactId || null,
      assigned_salesperson:
        parsed.data.assignedSalesperson || authorized.user.id,
      campaign_id: parsed.data.campaignId || null,
      related_message_id: parsed.data.relatedMessageId || null,
      outreach_message_id: outreachMessageId,
      title: parsed.data.title,
      description: parsed.data.description || null,
      objective: parsed.data.objective || null,
      channel: parsed.data.channel,
      approach: parsed.data.approach,
      scheduled_at: schedDate.toISOString(),
      timezone: parsed.data.timezone,
      priority: parsed.data.priority,
      status: outreachMessageId ? "draft" : "pending",
      approval_status: "draft",
      generated_subject: parsed.data.generatedSubject || null,
      generated_draft: parsed.data.generatedDraft || null,
      voice_script: voiceScript,
      internal_notes: parsed.data.internalNotes || null,
      created_by: authorized.user.id,
      updated_by: authorized.user.id,
    })
    .select("id")
    .single();

  if (error || !task) {
    return { error: "Follow-up task could not be created." };
  }

  await supabase.from("follow_up_execution_logs").insert({
    organization_id: orgId,
    business_unit_id: buId,
    task_id: task.id,
    attempt_number: 1,
    action: "scheduled",
    status: "success",
    actor_id: authorized.user.id,
    details: { scheduledAt: schedDate.toISOString(), channel: parsed.data.channel },
  });

  await supabase
    .from("prospects")
    .update({ next_follow_up_at: schedDate.toISOString() })
    .eq("id", parsed.data.prospectId)
    .eq("organization_id", orgId);

  revalidatePath("/follow-ups");
  revalidatePath(`/crm/prospects/${parsed.data.prospectId}`);
  return { success: "Follow-up scheduled." };
}

export async function rescheduleFollowUpAction(input: {
  taskId: string;
  scheduledAt: string;
}): Promise<FollowUpActionState> {
  const date = new Date(input.scheduledAt);
  if (Number.isNaN(date.getTime())) {
    return { error: "Invalid reschedule timestamp." };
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
  const { data: task, error } = await supabase
    .from("follow_up_tasks")
    .update({
      scheduled_at: date.toISOString(),
      status: "pending",
      updated_by: authorized.user.id,
    })
    .eq("id", input.taskId)
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .select("id, prospect_id")
    .maybeSingle();

  if (error || !task) return { error: "Could not reschedule follow-up." };

  await supabase.from("follow_up_execution_logs").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    task_id: task.id,
    attempt_number: 1,
    action: "rescheduled",
    status: "success",
    actor_id: authorized.user.id,
    details: { scheduledAt: date.toISOString() },
  });

  revalidatePath("/follow-ups");
  return { success: "Follow-up rescheduled." };
}

export async function reassignFollowUpAction(input: {
  taskId: string;
  assigneeId: string;
}): Promise<FollowUpActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const supabase = await createSupabaseServerClient();
  const orgId = authorized.membership.organization_id;

  if (input.assigneeId) {
    const { data: member } = await supabase
      .from("organization_members")
      .select("user_id")
      .eq("organization_id", orgId)
      .eq("user_id", input.assigneeId)
      .eq("status", "active")
      .maybeSingle();
    if (!member) return { error: "Assignee is not an active member." };
  }

  const { error } = await supabase
    .from("follow_up_tasks")
    .update({
      assigned_salesperson: input.assigneeId || null,
      updated_by: authorized.user.id,
    })
    .eq("id", input.taskId)
    .eq("organization_id", orgId);

  if (error) return { error: "Could not reassign follow-up." };
  revalidatePath("/follow-ups");
  return { success: "Follow-up reassigned." };
}

export async function completeFollowUpManuallyAction(input: {
  taskId: string;
  outcome?: string;
  notes?: string;
  meetingBooked?: boolean;
}): Promise<FollowUpActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const supabase = await createSupabaseServerClient();
  const nowIso = new Date().toISOString();

  const { data: task, error } = await supabase
    .from("follow_up_tasks")
    .update({
      status: "completed",
      completed_at: nowIso,
      outcome: input.outcome || (input.meetingBooked ? "meeting_booked" : "completed_manually"),
      meeting_booked: Boolean(input.meetingBooked),
      internal_notes: input.notes || null,
      updated_by: authorized.user.id,
    })
    .eq("id", input.taskId)
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .select("id, prospect_id, contact_id, title, channel, enrollment_id")
    .maybeSingle();

  if (error || !task) return { error: "Follow-up could not be completed." };

  await supabase.from("follow_up_execution_logs").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    task_id: task.id,
    enrollment_id: task.enrollment_id,
    attempt_number: 1,
    action: "completed",
    status: "success",
    actor_id: authorized.user.id,
    details: { meetingBooked: Boolean(input.meetingBooked), outcome: input.outcome ?? null },
  });

  await supabase.from("activities").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    prospect_id: task.prospect_id,
    contact_id: task.contact_id ?? null,
    activity_type: input.meetingBooked ? "meeting" : "follow_up",
    title: input.meetingBooked
      ? `Meeting booked via follow-up: ${task.title}`
      : `Follow-up completed: ${task.title}`,
    description: input.notes || null,
    outcome: input.outcome || (input.meetingBooked ? "meeting_booked" : "completed"),
    performed_by: authorized.user.id,
    occurred_at: nowIso,
  });

  revalidatePath("/follow-ups");
  revalidatePath(`/crm/prospects/${task.prospect_id}`);
  return { success: "Follow-up marked completed." };
}

export async function cancelFollowUpTaskAction(
  taskId: string,
): Promise<FollowUpActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const supabase = await createSupabaseServerClient();
  const { data: task, error } = await supabase
    .from("follow_up_tasks")
    .update({ status: "cancelled", updated_by: authorized.user.id })
    .eq("id", taskId)
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .select("id")
    .maybeSingle();

  if (error || !task) return { error: "Could not cancel follow-up." };

  await supabase.from("follow_up_execution_logs").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    task_id: task.id,
    attempt_number: 1,
    action: "cancelled",
    status: "success",
    actor_id: authorized.user.id,
  });

  revalidatePath("/follow-ups");
  return { success: "Follow-up cancelled (historical logs preserved)." };
}

export async function submitFollowUpForApprovalAction(
  taskId: string,
): Promise<FollowUpActionState> {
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

  const { data: task } = await supabase
    .from("follow_up_tasks")
    .select(
      "id, prospect_id, contact_id, channel, scheduled_at, generated_subject, generated_draft, voice_script, outreach_message_id, assigned_salesperson, title",
    )
    .eq("id", taskId)
    .eq("organization_id", orgId)
    .eq("business_unit_id", buId)
    .maybeSingle();

  if (!task) return { error: "Follow-up task not found." };
  if (!task.generated_draft?.trim()) {
    return { error: "Add or generate a follow-up message draft before submitting for approval." };
  }

  let messageId = task.outreach_message_id;
  if (!messageId) {
    const saved = await saveOutreachDraft({
      supabase,
      organizationId: orgId,
      businessUnitId: buId,
      userId: authorized.user.id,
      prospectId: task.prospect_id,
      contactId: task.contact_id,
      channel: task.channel as OutreachChannel,
      subject: task.generated_subject,
      body: task.generated_draft,
      tone: "consultative",
      voiceScript: task.voice_script as VoiceScript | null,
      nextFollowUpAt: task.scheduled_at,
    });
    if (!saved.ok) return { error: saved.error };
    messageId = saved.messageId;
    await supabase
      .from("follow_up_tasks")
      .update({ outreach_message_id: messageId })
      .eq("id", task.id);
  }

  const submitRes = await processApprovalDecisions({
    supabase,
    organizationId: orgId,
    businessUnitId: buId,
    actorId: authorized.user.id,
    actorRole: authorized.membership.role,
    messageIds: [messageId],
    decision: "submit",
  });

  if (!submitRes.ok) return { error: submitRes.error };

  await createFollowUpNotification(supabase, {
    organizationId: orgId,
    businessUnitId: buId,
    recipientUserId: task.assigned_salesperson,
    prospectId: task.prospect_id,
    taskId: task.id,
    messageId,
    notificationType: "approval_required",
    severity: "info",
    title: `Approval requested: ${task.title}`,
    dedupeKey: `approval_req:${messageId}`,
  });

  revalidatePath("/follow-ups");
  revalidatePath("/outreach");
  return { success: "Follow-up message submitted for human approval." };
}

export async function decideFollowUpApprovalAction(input: {
  taskId: string;
  decision: "approve" | "reject";
  notes?: string;
}): Promise<FollowUpActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(ADMIN_ROLES);
  } catch {
    return { error: "Owner, admin, or manager role is required to approve or reject." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const supabase = await createSupabaseServerClient();
  const { data: task } = await supabase
    .from("follow_up_tasks")
    .select("id, outreach_message_id")
    .eq("id", input.taskId)
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .maybeSingle();

  if (!task || !task.outreach_message_id) {
    return { error: "No linked outreach message draft found on this task." };
  }

  const res = await processApprovalDecisions({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
    actorId: authorized.user.id,
    actorRole: authorized.membership.role,
    messageIds: [task.outreach_message_id],
    decision: input.decision,
    notes: input.notes,
  });

  if (!res.ok) return { error: res.error };

  revalidatePath("/follow-ups");
  revalidatePath("/outreach");
  return { success: `Follow-up ${input.decision}d.` };
}

export async function createFollowUpSequenceAction(
  _prev: FollowUpActionState,
  formData: FormData,
): Promise<FollowUpActionState> {
  const raw = formValues(formData) as Record<string, unknown>;
  let steps = [];
  try {
    steps = JSON.parse(String(raw.stepsJson ?? "[]"));
  } catch {
    return { error: "Invalid sequence steps JSON." };
  }

  const parsed = createSequenceSchema.safeParse({
    ...raw,
    steps,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid sequence." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required to create sequences." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const supabase = await createSupabaseServerClient();
  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;

  const { data: seq, error } = await supabase
    .from("follow_up_sequences")
    .insert({
      organization_id: orgId,
      business_unit_id: buId,
      name: parsed.data.name,
      description: parsed.data.description || null,
      target_audience: parsed.data.targetAudience || null,
      channel: parsed.data.channel,
      approval_policy: parsed.data.approvalPolicy,
      respect_business_days: parsed.data.respectBusinessDays,
      timezone: parsed.data.timezone,
      stop_conditions: {
        stopOnReply: parsed.data.stopOnReply,
        stopOnOptOut: parsed.data.stopOnOptOut,
        stopOnConversion: parsed.data.stopOnConversion,
        stopOnMeetingBooked: parsed.data.stopOnMeetingBooked,
      },
      is_active: true,
      created_by: authorized.user.id,
      updated_by: authorized.user.id,
    })
    .select("id")
    .single();

  if (error || !seq) return { error: "Sequence could not be created." };

  const { error: stepsErr } = await supabase
    .from("follow_up_sequence_steps")
    .insert(
      parsed.data.steps.map((s) => ({
        organization_id: orgId,
        business_unit_id: buId,
        sequence_id: seq.id,
        step_order: s.stepOrder,
        day_offset: s.dayOffset,
        delay_hours: s.delayHours,
        title: s.title,
        objective: s.objective || null,
        channel: s.channel,
        approach: s.approach,
        template_id: s.templateId || null,
        ai_instructions: s.aiInstructions || null,
        requires_approval: s.requiresApproval,
      })),
    );

  if (stepsErr) return { error: "Sequence created, but steps could not be saved." };

  revalidatePath("/follow-ups");
  return { success: `Sequence "${parsed.data.name}" created with ${parsed.data.steps.length} steps.` };
}

export async function seedStarterSequenceAction(): Promise<FollowUpActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const templates = getStarterSequencesForBusinessUnit(
    context.activeUnit.slug || context.activeUnit.name,
  );
  const supabase = await createSupabaseServerClient();
  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;

  let created = 0;
  for (const tpl of templates) {
    const { data: existing } = await supabase
      .from("follow_up_sequences")
      .select("id")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .eq("name", tpl.name)
      .maybeSingle();

    if (existing) continue;

    const { data: seq } = await supabase
      .from("follow_up_sequences")
      .insert({
        organization_id: orgId,
        business_unit_id: buId,
        name: tpl.name,
        target_audience: tpl.targetAudience,
        description: tpl.description,
        channel: tpl.channel,
        approval_policy: "approve_every_message",
        respect_business_days: true,
        timezone: "Asia/Kolkata",
        is_active: true,
        created_by: authorized.user.id,
        updated_by: authorized.user.id,
      })
      .select("id")
      .single();

    if (seq) {
      await supabase.from("follow_up_sequence_steps").insert(
        tpl.steps.map((s) => ({
          organization_id: orgId,
          business_unit_id: buId,
          sequence_id: seq.id,
          step_order: s.stepOrder,
          day_offset: s.dayOffset,
          delay_hours: 0,
          title: s.title,
          objective: s.objective,
          channel: s.channel,
          approach: s.approach,
          ai_instructions: s.aiInstructions,
          requires_approval: true,
        })),
      );
      created += 1;
    }
  }

  revalidatePath("/follow-ups");
  return {
    success:
      created > 0
        ? `Loaded ${created} starter follow-up sequence for ${context.activeUnit.name}.`
        : `Starter sequence for ${context.activeUnit.name} is already loaded.`,
  };
}

export async function enrollProspectInSequenceAction(
  _prev: FollowUpActionState,
  formData: FormData,
): Promise<FollowUpActionState> {
  const parsed = enrollProspectSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid enrollment." };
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
  const res = await enrollProspectInSequence({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
    sequenceId: parsed.data.sequenceId,
    prospectId: parsed.data.prospectId,
    contactId: parsed.data.contactId || null,
    assignedSalesperson: parsed.data.assignedSalesperson || authorized.user.id,
    userId: authorized.user.id,
    startAt: parsed.data.startAt ? new Date(parsed.data.startAt) : undefined,
  });

  if (!res.ok) return { error: res.error };

  revalidatePath("/follow-ups");
  return {
    success: `Enrolled prospect and scheduled ${res.scheduledTasksCount} business-day follow-up step(s).`,
  };
}

export async function pauseResumeEnrollmentAction(input: {
  enrollmentId: string;
  action: "pause" | "resume" | "cancel";
}): Promise<FollowUpActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const supabase = await createSupabaseServerClient();
  const res = await pauseOrResumeEnrollment({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
    enrollmentId: input.enrollmentId,
    action: input.action,
    actorId: authorized.user.id,
  });

  if (!res.ok) return { error: res.error };
  revalidatePath("/follow-ups");
  return { success: `Sequence enrollment ${input.action}d.` };
}

export async function recordManualReplyAction(
  _prev: FollowUpActionState,
  formData: FormData,
): Promise<FollowUpActionState> {
  const parsed = recordReplySchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid reply details." };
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
  const res = await processInboundProspectReply({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
    prospectId: parsed.data.prospectId,
    contactId: parsed.data.contactId || null,
    relatedOutboundMessageId: parsed.data.messageId || null,
    channel: parsed.data.channel,
    replyText: parsed.data.replyText,
    explicitClassification: parsed.data.classification,
    useAiClassification: parsed.data.useAiClassification,
    actorId: authorized.user.id,
  });

  revalidatePath("/follow-ups");
  revalidatePath("/outreach");
  return {
    success: `Reply recorded (${res.classification}). Paused ${res.stoppedEnrollments} sequence(s) and cancelled ${res.cancelledTasks} automated task(s).`,
  };
}

export async function addHolidayAction(
  _prev: FollowUpActionState,
  formData: FormData,
): Promise<FollowUpActionState> {
  const parsed = holidaySchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid holiday." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(ADMIN_ROLES);
  } catch {
    return { error: "Manager, admin, or owner role required." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("follow_up_holidays").insert({
    organization_id: authorized.membership.organization_id,
    holiday_date: parsed.data.holidayDate,
    name: parsed.data.name,
    created_by: authorized.user.id,
  });

  if (error) return { error: "Could not add holiday (date may already exist)." };
  revalidatePath("/follow-ups");
  return { success: "Holiday saved for business-day scheduling." };
}

export async function runSchedulerNowAction(): Promise<FollowUpActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(ADMIN_ROLES);
  } catch {
    return { error: "Manager, admin, or owner role required to trigger scheduler." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const supabase = await createSupabaseServerClient();
  const summary = await runFollowUpScheduler({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
  });

  revalidatePath("/follow-ups");
  revalidatePath("/outreach");
  return {
    success: `Scheduler pass (${summary.workerId}): ${summary.markedDueCount} due, ${summary.markedOverdueCount} overdue, ${summary.dispatchedCount} approved sent, ${summary.approvalBlockedCount} waiting approval, ${summary.complianceBlockedCount} compliance-blocked.`,
  };
}

export async function markNotificationReadAction(
  notificationId: string,
): Promise<FollowUpActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole([
      ...WRITE_ROLES,
      "viewer",
    ]);
  } catch {
    return { error: "Authentication required." };
  }

  const supabase = await createSupabaseServerClient();
  await supabase
    .from("follow_up_notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("id", notificationId)
    .eq("organization_id", authorized.membership.organization_id);

  revalidatePath("/follow-ups");
  return { success: "Marked read." };
}
