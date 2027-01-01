import type { SupabaseClient } from "@supabase/supabase-js";
import { checkCommunicationEligibility } from "../outreach/compliance-service";
import type { OutreachChannel } from "../outreach/types";

export function formatDateInTimezone(date: Date, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const y = parts.find((p) => p.type === "year")?.value ?? "1970";
    const m = parts.find((p) => p.type === "month")?.value ?? "01";
    const d = parts.find((p) => p.type === "day")?.value ?? "01";
    return `${y}-${m}-${d}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function getWeekdayInTimezone(date: Date, timezone: string): number {
  try {
    const short = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      weekday: "short",
    }).format(date);
    const map: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    return map[short] ?? date.getUTCDay();
  } catch {
    return date.getUTCDay();
  }
}

export function computeBusinessScheduledAt(params: {
  baseDate: Date;
  dayOffset: number;
  delayHours?: number;
  timezone: string;
  respectBusinessDays: boolean;
  holidayDates: Set<string>;
}): Date {
  const target = new Date(
    params.baseDate.getTime() +
      params.dayOffset * 86_400_000 +
      (params.delayHours ?? 0) * 3_600_000,
  );

  if (!params.respectBusinessDays && params.holidayDates.size === 0) {
    return target;
  }

  let safety = 0;
  while (safety < 30) {
    const weekday = getWeekdayInTimezone(target, params.timezone);
    const isoDate = formatDateInTimezone(target, params.timezone);
    const isWeekend = params.respectBusinessDays && (weekday === 0 || weekday === 6);
    const isHoliday = params.holidayDates.has(isoDate);
    if (!isWeekend && !isHoliday) break;
    target.setTime(target.getTime() + 86_400_000);
    safety += 1;
  }

  return target;
}

export async function enrollProspectInSequence(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  sequenceId: string;
  prospectId: string;
  contactId?: string | null;
  assignedSalesperson?: string | null;
  userId: string;
  startAt?: Date;
  bypassQuietHours?: boolean;
}): Promise<
  | { ok: true; enrollmentId: string; scheduledTasksCount: number }
  | { ok: false; statusCode: number; error: string; reasons?: string[] }
> {
  // 1. Load sequence & steps
  const { data: sequence } = await params.supabase
    .from("follow_up_sequences")
    .select(
      "id, name, channel, approval_policy, respect_business_days, timezone, is_active",
    )
    .eq("id", params.sequenceId)
    .eq("organization_id", params.organizationId)
    .eq("business_unit_id", params.businessUnitId)
    .maybeSingle();

  if (!sequence || !sequence.is_active) {
    return {
      ok: false,
      statusCode: 404,
      error: "Follow-up sequence was not found or is inactive.",
    };
  }

  const { data: steps } = await params.supabase
    .from("follow_up_sequence_steps")
    .select(
      "id, step_order, day_offset, delay_hours, title, objective, channel, approach, template_id, ai_instructions, requires_approval",
    )
    .eq("sequence_id", sequence.id)
    .eq("organization_id", params.organizationId)
    .order("step_order", { ascending: true });

  const stepRows = (steps ?? []) as Array<{
    id: string;
    step_order: number;
    day_offset: number;
    delay_hours: number;
    title: string;
    objective: string | null;
    channel: OutreachChannel;
    approach: string;
    template_id: string | null;
    ai_instructions: string | null;
    requires_approval: boolean;
  }>;

  if (stepRows.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      error: "Sequence has no steps configured.",
    };
  }

  // 2. Prevent duplicate active/paused enrollment
  const { data: existingEnrollment } = await params.supabase
    .from("follow_up_enrollments")
    .select("id, status")
    .eq("organization_id", params.organizationId)
    .eq("sequence_id", sequence.id)
    .eq("prospect_id", params.prospectId)
    .in("status", ["active", "paused"])
    .maybeSingle();

  if (existingEnrollment) {
    return {
      ok: false,
      statusCode: 409,
      error: `Prospect is already enrolled in this sequence (${existingEnrollment.status}).`,
    };
  }

  // 3. Verify communication eligibility, consent, opt-out & suppression for sequence channels
  const distinctChannels = [...new Set(stepRows.map((s) => s.channel))];
  for (const ch of distinctChannels) {
    const eligibility = await checkCommunicationEligibility({
      supabase: params.supabase,
      organizationId: params.organizationId,
      businessUnitId: params.businessUnitId,
      prospectId: params.prospectId,
      contactId: params.contactId ?? null,
      channel: ch,
      bypassQuietHours: params.bypassQuietHours,
    });

    if (!eligibility.eligible) {
      return {
        ok: false,
        statusCode: 422,
        error: `Cannot enroll prospect for ${ch}: ${eligibility.reasons[0] ?? "Ineligible"}`,
        reasons: eligibility.reasons,
      };
    }
  }

  // 4. Load org holidays for business-day scheduling
  const { data: holidayRows } = await params.supabase
    .from("follow_up_holidays")
    .select("holiday_date")
    .eq("organization_id", params.organizationId);
  const holidayDates = new Set(
    ((holidayRows ?? []) as Array<{ holiday_date: string }>).map(
      (h) => h.holiday_date,
    ),
  );

  // 5. Create enrollment
  const { data: enrollment, error: enrollErr } = await params.supabase
    .from("follow_up_enrollments")
    .insert({
      organization_id: params.organizationId,
      business_unit_id: params.businessUnitId,
      sequence_id: sequence.id,
      prospect_id: params.prospectId,
      contact_id: params.contactId || null,
      assigned_salesperson: params.assignedSalesperson || params.userId,
      status: "active",
      current_step_order: 0,
      enrolled_by: params.userId,
    })
    .select("id")
    .single();

  if (enrollErr || !enrollment) {
    return {
      ok: false,
      statusCode: 409,
      error:
        enrollErr?.code === "23505"
          ? "Prospect is already enrolled in this sequence."
          : "Could not create follow-up enrollment.",
    };
  }

  // 6. Schedule step tasks respecting business days & holidays
  const baseDate = params.startAt ?? new Date();
  const tasksToInsert = stepRows.map((step) => {
    const scheduledDate = computeBusinessScheduledAt({
      baseDate,
      dayOffset: step.day_offset,
      delayHours: step.delay_hours,
      timezone: sequence.timezone || "Asia/Kolkata",
      respectBusinessDays: Boolean(sequence.respect_business_days),
      holidayDates,
    });

    return {
      organization_id: params.organizationId,
      business_unit_id: params.businessUnitId,
      prospect_id: params.prospectId,
      contact_id: params.contactId || null,
      assigned_salesperson: params.assignedSalesperson || params.userId,
      sequence_id: sequence.id,
      enrollment_id: enrollment.id,
      sequence_step_id: step.id,
      title: step.title,
      description: step.ai_instructions || null,
      objective: step.objective || null,
      channel: step.channel,
      approach: step.approach,
      scheduled_at: scheduledDate.toISOString(),
      timezone: sequence.timezone || "Asia/Kolkata",
      priority: "medium",
      status: "pending",
      approval_status: "draft",
      idempotency_key: `seq-${enrollment.id}-step-${step.id}`,
      created_by: params.userId,
      updated_by: params.userId,
    };
  });

  const { data: createdTasks, error: tasksErr } = await params.supabase
    .from("follow_up_tasks")
    .insert(tasksToInsert)
    .select("id");

  if (tasksErr) {
    return {
      ok: false,
      statusCode: 500,
      error: "Enrollment created, but follow-up tasks could not be scheduled.",
    };
  }

  const insertedTasks = (createdTasks ?? []) as Array<{ id: string }>;
  if (insertedTasks.length > 0) {
    await params.supabase.from("follow_up_execution_logs").insert(
      insertedTasks.map((t) => ({
        organization_id: params.organizationId,
        business_unit_id: params.businessUnitId,
        task_id: t.id,
        enrollment_id: enrollment.id,
        attempt_number: 1,
        action: "scheduled",
        status: "success",
        actor_id: params.userId,
        details: { sequenceId: sequence.id },
      })),
    );
  }

  return {
    ok: true,
    enrollmentId: enrollment.id,
    scheduledTasksCount: insertedTasks.length,
  };
}

export async function pauseOrResumeEnrollment(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  enrollmentId: string;
  action: "pause" | "resume" | "cancel";
  reason?: string;
  actorId: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const nowIso = new Date().toISOString();
  const { data: enrollment } = await params.supabase
    .from("follow_up_enrollments")
    .select("id, status, prospect_id")
    .eq("id", params.enrollmentId)
    .eq("organization_id", params.organizationId)
    .eq("business_unit_id", params.businessUnitId)
    .maybeSingle();

  if (!enrollment) return { ok: false, error: "Enrollment not found." };

  if (params.action === "pause") {
    await params.supabase
      .from("follow_up_enrollments")
      .update({
        status: "paused",
        paused_at: nowIso,
        stop_reason: params.reason || "Paused manually",
      })
      .eq("id", enrollment.id);

    await params.supabase
      .from("follow_up_tasks")
      .update({ status: "paused", updated_by: params.actorId })
      .eq("enrollment_id", enrollment.id)
      .in("status", ["pending", "due", "overdue", "draft", "pending_approval", "scheduled"]);

    return { ok: true };
  }

  if (params.action === "resume") {
    if (enrollment.status !== "paused") {
      return { ok: false, error: "Only paused enrollments can be resumed." };
    }
    await params.supabase
      .from("follow_up_enrollments")
      .update({
        status: "active",
        resumed_at: nowIso,
        stop_reason: null,
      })
      .eq("id", enrollment.id);

    await params.supabase
      .from("follow_up_tasks")
      .update({ status: "pending", updated_by: params.actorId })
      .eq("enrollment_id", enrollment.id)
      .eq("status", "paused");

    return { ok: true };
  }

  // Cancel
  await params.supabase
    .from("follow_up_enrollments")
    .update({
      status: "cancelled",
      stopped_at: nowIso,
      stop_reason: params.reason || "Cancelled manually",
    })
    .eq("id", enrollment.id);

  await params.supabase
    .from("follow_up_tasks")
    .update({ status: "cancelled", updated_by: params.actorId })
    .eq("enrollment_id", enrollment.id)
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

  return { ok: true };
}
