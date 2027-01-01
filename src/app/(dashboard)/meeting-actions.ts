"use server";

import { revalidatePath } from "next/cache";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createFollowUpNotification } from "@/lib/follow-ups/notifications-service";
import {
  processDueMeetingReminders,
  scheduleMeetingReminders,
} from "@/lib/meetings/reminder-service";
import {
  availabilityRuleSchema,
  createBookingLinkSchema,
  createMeetingSchema,
  meetingNotesSchema,
  meetingStatusEnum,
} from "@/lib/meetings/schemas";
import { STARTER_AGENDA_TEMPLATES } from "@/lib/meetings/types";
import { saveOutreachDraft } from "@/lib/outreach/outreach-service";
import type { OutreachChannel } from "@/lib/outreach/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type MeetingActionState = {
  error?: string;
  success?: string;
  meetingId?: string;
};

const WRITE_ROLES: Array<
  "owner" | "admin" | "manager" | "sales" | "researcher"
> = ["owner", "admin", "manager", "sales", "researcher"];

function formValues(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

export async function saveMeetingAction(
  _prev: MeetingActionState,
  formData: FormData,
): Promise<MeetingActionState> {
  const raw = formValues(formData);
  const parsed = createMeetingSchema.safeParse({
    ...raw,
    reminderIntervals: [1440, 60, 15],
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid meeting input." };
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

  const startDate = new Date(parsed.data.startAt);
  const endDate = new Date(parsed.data.endAt);
  if (
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(endDate.getTime()) ||
    endDate.getTime() <= startDate.getTime()
  ) {
    return { error: "End time must be after start time." };
  }

  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;
  const assignee = parsed.data.assignedSalesperson || authorized.user.id;
  const supabase = await createSupabaseServerClient();

  // Application-level double-booking check (also enforced by DB trigger)
  if (!["cancelled", "no_show"].includes(parsed.data.status)) {
    let overlapQuery = supabase
      .from("meetings")
      .select("id, title, start_at, end_at")
      .eq("organization_id", orgId)
      .eq("assigned_salesperson", assignee)
      .not("status", "in", "(cancelled,no_show)")
      .lt("start_at", endDate.toISOString())
      .gt("end_at", startDate.toISOString());

    if (parsed.data.meetingId) {
      overlapQuery = overlapQuery.neq("id", parsed.data.meetingId);
    }

    const { data: conflicts } = await overlapQuery.limit(1);
    if (conflicts && conflicts.length > 0) {
      return {
        error: `Double-booking blocked: conflicts with "${conflicts[0].title}".`,
      };
    }
  }

  const payload = {
    organization_id: orgId,
    business_unit_id: buId,
    prospect_id: parsed.data.prospectId || null,
    contact_id: parsed.data.contactId || null,
    assigned_salesperson: assignee,
    title: parsed.data.title,
    meeting_type: parsed.data.meetingType,
    description: parsed.data.description || null,
    objective: parsed.data.objective || null,
    start_at: startDate.toISOString(),
    end_at: endDate.toISOString(),
    timezone: parsed.data.timezone,
    location_or_url: parsed.data.locationOrUrl || null,
    meeting_provider: parsed.data.meetingProvider,
    status: parsed.data.status,
    priority: parsed.data.priority,
    campaign_id: parsed.data.campaignId || null,
    conversation_id: parsed.data.conversationId || null,
    follow_up_task_id: parsed.data.followUpTaskId || null,
  };

  let meetingId = parsed.data.meetingId || "";

  if (meetingId) {
    const { data: existing } = await supabase
      .from("meetings")
      .select("id, start_at, reschedule_count")
      .eq("id", meetingId)
      .eq("organization_id", orgId)
      .maybeSingle();

    if (!existing) return { error: "Meeting not found." };

    const timeChanged =
      new Date(existing.start_at).getTime() !== startDate.getTime();
    const { error } = await supabase
      .from("meetings")
      .update({
        ...payload,
        reschedule_count: timeChanged
          ? (existing.reschedule_count ?? 0) + 1
          : existing.reschedule_count ?? 0,
      })
      .eq("id", meetingId)
      .eq("organization_id", orgId);

    if (error) return { error: error.message };
  } else {
    const { data, error } = await supabase
      .from("meetings")
      .insert({
        ...payload,
        created_by: authorized.user.id,
      })
      .select("id")
      .single();

    if (error || !data) {
      return { error: error?.message ?? "Failed to create meeting." };
    }
    meetingId = data.id;

    await createFollowUpNotification(supabase, {
      organizationId: orgId,
      businessUnitId: buId,
      recipientUserId: assignee,
      prospectId: parsed.data.prospectId || null,
      notificationType: "meeting_confirmed",
      title: `Meeting scheduled: ${parsed.data.title}`,
      body: `Starts ${startDate.toLocaleString()} (${parsed.data.timezone})`,
      dedupeKey: `meet_created:${meetingId}`,
    });
  }

  if (!["cancelled", "completed", "no_show"].includes(parsed.data.status)) {
    await scheduleMeetingReminders({
      supabase,
      organizationId: orgId,
      businessUnitId: buId,
      meetingId,
      recipientUserId: assignee,
      startAtIso: startDate.toISOString(),
      intervalsMinutes: parsed.data.reminderIntervals,
    });
  }

  if (parsed.data.prospectId) {
    await supabase.from("activities").insert({
      organization_id: orgId,
      business_unit_id: buId,
      prospect_id: parsed.data.prospectId,
      activity_type: "meeting",
      title: parsed.data.meetingId
        ? `Meeting updated: ${parsed.data.title}`
        : `Meeting scheduled: ${parsed.data.title}`,
      description: `${startDate.toISOString()} (${parsed.data.meetingType})`,
      outcome: parsed.data.status,
      performed_by: authorized.user.id,
    });
  }

  revalidatePath("/meetings");
  return {
    success: parsed.data.meetingId
      ? "Meeting updated and reminders refreshed."
      : "Meeting scheduled and reminders queued.",
    meetingId,
  };
}

export async function updateMeetingStatusAction(
  meetingId: string,
  statusRaw: string,
  newStartAt?: string,
  newEndAt?: string,
): Promise<MeetingActionState> {
  const parsedStatus = meetingStatusEnum.safeParse(statusRaw);
  if (!parsedStatus.success) return { error: "Invalid status." };

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: meeting } = await supabase
    .from("meetings")
    .select(
      "id, title, business_unit_id, prospect_id, assigned_salesperson, start_at, end_at, reschedule_count",
    )
    .eq("id", meetingId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!meeting) return { error: "Meeting not found." };

  const updates: Record<string, unknown> = { status: parsedStatus.data };

  if (newStartAt && newEndAt) {
    const startMs = new Date(newStartAt).getTime();
    const endMs = new Date(newEndAt).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      return { error: "Invalid reschedule times." };
    }
    updates.start_at = new Date(startMs).toISOString();
    updates.end_at = new Date(endMs).toISOString();
    updates.reschedule_count = (meeting.reschedule_count ?? 0) + 1;
  }

  const { error } = await supabase
    .from("meetings")
    .update(updates)
    .eq("id", meetingId)
    .eq("organization_id", orgId);

  if (error) return { error: error.message };

  if (["cancelled", "completed", "no_show"].includes(parsedStatus.data)) {
    await supabase
      .from("meeting_reminders")
      .update({ status: "cancelled" })
      .eq("meeting_id", meetingId)
      .eq("organization_id", orgId)
      .eq("status", "pending");
  } else if (newStartAt) {
    await scheduleMeetingReminders({
      supabase,
      organizationId: orgId,
      businessUnitId: meeting.business_unit_id,
      meetingId,
      recipientUserId: meeting.assigned_salesperson,
      startAtIso: newStartAt,
    });
  }

  const notifMap: Partial<
    Record<
      string,
      "meeting_confirmed" | "meeting_rescheduled" | "meeting_cancelled" | "meeting_no_show" | "meeting_notes_required"
    >
  > = {
    confirmed: "meeting_confirmed",
    rescheduled: "meeting_rescheduled",
    cancelled: "meeting_cancelled",
    no_show: "meeting_no_show",
    completed: "meeting_notes_required",
  };

  const nType = notifMap[parsedStatus.data];
  if (nType) {
    await createFollowUpNotification(supabase, {
      organizationId: orgId,
      businessUnitId: meeting.business_unit_id,
      recipientUserId: meeting.assigned_salesperson,
      prospectId: meeting.prospect_id,
      notificationType: nType,
      severity: parsedStatus.data === "no_show" ? "warning" : "info",
      title: `Meeting ${parsedStatus.data.replaceAll("_", " ")}: ${meeting.title}`,
      dedupeKey: `meet_status:${meetingId}:${parsedStatus.data}:${Date.now()}`,
    });
  }

  revalidatePath("/meetings");
  return { success: `Meeting marked as ${parsedStatus.data.replaceAll("_", " ")}.` };
}

export async function saveMeetingNotesAction(
  _prev: MeetingActionState,
  formData: FormData,
): Promise<MeetingActionState> {
  const parsed = meetingNotesSchema.safeParse({
    ...formValues(formData),
    recordingConsentConfirmed: formData.get("recordingConsentConfirmed") === "on",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid notes." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { error: notesErr } = await supabase.from("meeting_notes").upsert(
    {
      meeting_id: parsed.data.meetingId,
      organization_id: orgId,
      business_unit_id: context.activeUnit.id,
      discussion_summary: parsed.data.discussionSummary || null,
      prospect_requirements: parsed.data.prospectRequirements || null,
      business_challenges: parsed.data.businessChallenges || null,
      budget_info: parsed.data.budgetInfo || null,
      timeline: parsed.data.timeline || null,
      decision_maker_details: parsed.data.decisionMakerDetails || null,
      objections: parsed.data.objections || null,
      questions: parsed.data.questions || null,
      solutions_discussed: parsed.data.solutionsDiscussed || null,
      commercial_expectations: parsed.data.commercialExpectations || null,
      commitments_made: parsed.data.commitmentsMade || null,
      next_steps: parsed.data.nextSteps || null,
      responsible_person: parsed.data.responsiblePerson || null,
      follow_up_date: parsed.data.followUpDate || null,
      private_internal_notes: parsed.data.privateInternalNotes || null,
      transcript_text: parsed.data.transcriptText || null,
      recording_consent_confirmed: Boolean(parsed.data.recordingConsentConfirmed),
      updated_by: authorized.user.id,
    },
    { onConflict: "meeting_id" },
  );

  if (notesErr) return { error: notesErr.message };

  const meetingUpdate: Record<string, unknown> = {};
  if (parsed.data.outcome) meetingUpdate.outcome = parsed.data.outcome;
  if (parsed.data.nextAction) meetingUpdate.next_action = parsed.data.nextAction;
  if (Object.keys(meetingUpdate).length > 0) {
    await supabase
      .from("meetings")
      .update(meetingUpdate)
      .eq("id", parsed.data.meetingId)
      .eq("organization_id", orgId);
  }

  revalidatePath("/meetings");
  return { success: "Meeting notes and outcome saved." };
}

export async function createAvailabilityRuleAction(
  _prev: MeetingActionState,
  formData: FormData,
): Promise<MeetingActionState> {
  const parsed = availabilityRuleSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid availability rule." };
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
  const { error } = await supabase.from("meeting_availability").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    user_id: authorized.user.id,
    rule_type: parsed.data.ruleType,
    day_of_week:
      parsed.data.ruleType === "weekly" || parsed.data.ruleType === "break"
        ? (parsed.data.dayOfWeek ?? null)
        : null,
    specific_date: parsed.data.specificDate || null,
    start_time: parsed.data.startTime || null,
    end_time: parsed.data.endTime || null,
    blocked_start_at: parsed.data.blockedStartAt
      ? new Date(parsed.data.blockedStartAt).toISOString()
      : null,
    blocked_end_at: parsed.data.blockedEndAt
      ? new Date(parsed.data.blockedEndAt).toISOString()
      : null,
    timezone: parsed.data.timezone,
    label: parsed.data.label || null,
  });

  if (error) return { error: error.message };
  revalidatePath("/meetings");
  return { success: "Availability rule added." };
}

export async function deleteAvailabilityRuleAction(
  ruleId: string,
): Promise<MeetingActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("meeting_availability")
    .delete()
    .eq("id", ruleId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: error.message };
  revalidatePath("/meetings");
  return { success: "Availability rule removed." };
}

export async function createBookingLinkAction(
  _prev: MeetingActionState,
  formData: FormData,
): Promise<MeetingActionState> {
  const parsed = createBookingLinkSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid booking link." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager", "sales"]);
  } catch {
    return { error: "Permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("meeting_booking_links").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    owner_user_id: authorized.user.id,
    slug: parsed.data.slug,
    title: parsed.data.title,
    description: parsed.data.description || null,
    meeting_type: parsed.data.meetingType,
    duration_minutes: parsed.data.durationMinutes,
    buffer_before_minutes: parsed.data.bufferBeforeMinutes,
    buffer_after_minutes: parsed.data.bufferAfterMinutes,
    min_notice_hours: parsed.data.minNoticeHours,
    max_advance_days: parsed.data.maxAdvanceDays,
    max_meetings_per_day: parsed.data.maxMeetingsPerDay,
    timezone: parsed.data.timezone,
    work_start_time: parsed.data.workStartTime,
    work_end_time: parsed.data.workEndTime,
    is_active: true,
  });

  if (error) return { error: error.message };
  revalidatePath("/meetings");
  return { success: `Booking link created: /book/${parsed.data.slug}` };
}

export async function confirmBookingRequestAction(
  requestId: string,
): Promise<MeetingActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager", "sales"]);
  } catch {
    return { error: "Permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: req } = await supabase
    .from("meeting_booking_requests")
    .select("*")
    .eq("id", requestId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!req) return { error: "Booking request not found." };
  if (req.status === "confirmed" && req.meeting_id) {
    return { success: "Booking request is already confirmed." };
  }

  const { data: meeting, error: meetErr } = await supabase
    .from("meetings")
    .insert({
      organization_id: orgId,
      business_unit_id: req.business_unit_id,
      assigned_salesperson: authorized.user.id,
      title: `${req.meeting_type.replaceAll("_", " ")}: ${req.business_name}`,
      meeting_type: req.meeting_type,
      description: req.description || `Booked by ${req.prospect_name} (${req.email})`,
      start_at: req.requested_start_at,
      end_at: req.requested_end_at,
      timezone: req.timezone,
      meeting_provider: "internal",
      status: "confirmed",
      priority: "medium",
      created_by: authorized.user.id,
    })
    .select("id")
    .single();

  if (meetErr || !meeting) {
    return { error: meetErr?.message ?? "Failed to create meeting from booking." };
  }

  await supabase
    .from("meeting_booking_requests")
    .update({ status: "confirmed", meeting_id: meeting.id })
    .eq("id", requestId)
    .eq("organization_id", orgId);

  await scheduleMeetingReminders({
    supabase,
    organizationId: orgId,
    businessUnitId: req.business_unit_id,
    meetingId: meeting.id,
    recipientUserId: authorized.user.id,
    startAtIso: req.requested_start_at,
  });

  await createFollowUpNotification(supabase, {
    organizationId: orgId,
    businessUnitId: req.business_unit_id,
    recipientUserId: authorized.user.id,
    notificationType: "meeting_confirmed",
    title: `Booking confirmed: ${req.business_name}`,
    dedupeKey: `booking_confirm:${requestId}`,
  });

  revalidatePath("/meetings");
  return { success: "Booking confirmed and meeting created.", meetingId: meeting.id };
}

export async function declineBookingRequestAction(
  requestId: string,
): Promise<MeetingActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager", "sales"]);
  } catch {
    return { error: "Permission required." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("meeting_booking_requests")
    .update({ status: "declined" })
    .eq("id", requestId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: error.message };
  revalidatePath("/meetings");
  return { success: "Booking request declined." };
}

export async function seedStarterAgendaTemplatesAction(): Promise<MeetingActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  let created = 0;
  for (const tpl of STARTER_AGENDA_TEMPLATES) {
    const { data: existing } = await supabase
      .from("meeting_agenda_templates")
      .select("id")
      .eq("organization_id", orgId)
      .eq("name", tpl.name)
      .maybeSingle();

    if (existing) continue;
    const { error } = await supabase.from("meeting_agenda_templates").insert({
      organization_id: orgId,
      business_unit_id: context.activeUnit.id,
      name: tpl.name,
      meeting_type: tpl.meetingType,
      items: tpl.items,
      created_by: authorized.user.id,
    });
    if (!error) created += 1;
  }

  revalidatePath("/meetings");
  return {
    success:
      created > 0
        ? `Added ${created} starter agenda template(s).`
        : "Starter agenda templates already exist.",
  };
}

export async function applyAgendaTemplateAction(
  meetingId: string,
  templateId: string,
): Promise<MeetingActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: tpl } = await supabase
    .from("meeting_agenda_templates")
    .select("items")
    .eq("id", templateId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!tpl) return { error: "Agenda template not found." };

  const items = (tpl.items as Array<{
    title: string;
    description?: string;
    durationMinutes?: number;
  }>) ?? [];

  if (items.length === 0) return { error: "Template has no agenda items." };

  await supabase
    .from("meeting_agenda_items")
    .delete()
    .eq("meeting_id", meetingId)
    .eq("organization_id", orgId);

  const { error } = await supabase.from("meeting_agenda_items").insert(
    items.map((item, idx) => ({
      organization_id: orgId,
      meeting_id: meetingId,
      sort_order: idx,
      title: item.title,
      description: item.description ?? null,
      duration_minutes: item.durationMinutes ?? 5,
    })),
  );

  if (error) return { error: error.message };
  revalidatePath("/meetings");
  return { success: `Applied ${items.length} agenda items.` };
}

export async function createPostMeetingActionItemAction(params: {
  meetingId: string;
  actionType:
    | "thank_you_email"
    | "whatsapp_follow_up"
    | "follow_up_task"
    | "schedule_meeting"
    | "prepare_proposal"
    | "create_deal"
    | "internal_task"
    | "mark_not_interested";
  title: string;
  description?: string;
}): Promise<MeetingActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: meeting } = await supabase
    .from("meetings")
    .select("id, business_unit_id")
    .eq("id", params.meetingId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!meeting) return { error: "Meeting not found." };

  const { error } = await supabase.from("meeting_action_items").insert({
    organization_id: orgId,
    business_unit_id: meeting.business_unit_id,
    meeting_id: params.meetingId,
    action_type: params.actionType,
    title: params.title,
    description: params.description ?? null,
    assigned_to: authorized.user.id,
    status: "pending_review",
  });

  if (error) return { error: error.message };
  revalidatePath("/meetings");
  return { success: "Post-meeting action added for review." };
}

export async function approveMeetingActionItemAction(
  itemId: string,
): Promise<MeetingActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager", "sales"]);
  } catch {
    return { error: "Permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: item } = await supabase
    .from("meeting_action_items")
    .select("*")
    .eq("id", itemId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!item) return { error: "Action item not found." };
  if (item.status === "executed") return { success: "Already executed." };

  const { data: meeting } = await supabase
    .from("meetings")
    .select("prospect_id, contact_id, title")
    .eq("id", item.meeting_id)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (
    (item.action_type === "thank_you_email" ||
      item.action_type === "whatsapp_follow_up") &&
    meeting?.prospect_id
  ) {
    const channel: OutreachChannel =
      item.action_type === "thank_you_email" ? "email" : "whatsapp";
    const draftRes = await saveOutreachDraft({
      supabase,
      organizationId: orgId,
      businessUnitId: item.business_unit_id,
      prospectId: meeting.prospect_id,
      contactId: meeting.contact_id,
      channel,
      subject:
        channel === "email" ? `Thank you for meeting — ${meeting.title}` : null,
      body:
        item.description ||
        `Hi, thank you for your time during "${meeting.title}". Let us know if you have any questions on the next steps we discussed.`,
      tone: "professional",
      userId: authorized.user.id,
    });
    if (!draftRes.ok) return { error: draftRes.error };

    await supabase
      .from("meeting_action_items")
      .update({
        status: "executed",
        linked_outreach_message_id: draftRes.messageId,
      })
      .eq("id", itemId)
      .eq("organization_id", orgId);

    revalidatePath("/meetings");
    revalidatePath("/outreach");
    return {
      success:
        "Draft outreach message created in Step 14 Approval Queue (never auto-sent).",
    };
  }

  if (item.action_type === "follow_up_task" && meeting?.prospect_id) {
    const due = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const { data: task, error: taskErr } = await supabase
      .from("follow_up_tasks")
      .insert({
        organization_id: orgId,
        business_unit_id: item.business_unit_id,
        prospect_id: meeting.prospect_id,
        contact_id: meeting.contact_id,
        assigned_to: authorized.user.id,
        title: item.title,
        description: item.description ?? null,
        channel: "email",
        priority: "medium",
        status: "pending",
        scheduled_for: due,
        timezone: "Asia/Kolkata",
        created_by: authorized.user.id,
      })
      .select("id")
      .single();

    if (taskErr) return { error: taskErr.message };

    await supabase
      .from("meeting_action_items")
      .update({ status: "executed", linked_follow_up_id: task?.id ?? null })
      .eq("id", itemId)
      .eq("organization_id", orgId);

    revalidatePath("/meetings");
    revalidatePath("/follow-ups");
    return { success: "Follow-up task created." };
  }

  await supabase
    .from("meeting_action_items")
    .update({ status: "approved" })
    .eq("id", itemId)
    .eq("organization_id", orgId);

  revalidatePath("/meetings");
  return { success: "Action approved." };
}

export async function convertMeetingToDealAction(
  meetingId: string,
): Promise<MeetingActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager", "sales"]);
  } catch {
    return { error: "Permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: meeting } = await supabase
    .from("meetings")
    .select("id, title, business_unit_id, prospect_id, deal_id, assigned_salesperson")
    .eq("id", meetingId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!meeting) return { error: "Meeting not found." };
  if (meeting.deal_id) {
    return { success: "Meeting is already linked to a deal." };
  }
  if (!meeting.prospect_id) {
    return { error: "Link a CRM prospect to this meeting before creating a deal." };
  }

  const { data: stage } = await supabase
    .from("pipeline_stages")
    .select("id")
    .eq("organization_id", orgId)
    .eq("business_unit_id", meeting.business_unit_id)
    .order("position", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!stage) {
    return {
      error:
        "No pipeline stage exists yet for this business unit. Initialize default stages on /deals first.",
    };
  }

  const { data: deal, error: dealErr } = await supabase
    .from("deals")
    .insert({
      organization_id: orgId,
      business_unit_id: meeting.business_unit_id,
      prospect_id: meeting.prospect_id,
      pipeline_stage_id: stage.id,
      title: `Opportunity: ${meeting.title}`,
      assigned_to: meeting.assigned_salesperson ?? authorized.user.id,
      meeting_id: meeting.id,
      status: "open",
    })
    .select("id")
    .single();

  if (dealErr || !deal) {
    return { error: dealErr?.message ?? "Failed to create deal." };
  }

  await supabase
    .from("meetings")
    .update({ deal_id: deal.id })
    .eq("id", meetingId)
    .eq("organization_id", orgId);

  revalidatePath("/meetings");
  return { success: "Qualified meeting converted to deal and linked." };
}

export async function processMeetingRemindersNowAction(): Promise<MeetingActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  } catch {
    return { error: "Manager or admin permission required." };
  }

  const supabase = await createSupabaseServerClient();
  const result = await processDueMeetingReminders({
    supabase,
    organizationId: authorized.membership.organization_id,
  });

  revalidatePath("/meetings");
  revalidatePath("/follow-ups");
  return {
    success: `Processed ${result.processedCount} due meeting reminder(s).`,
  };
}
