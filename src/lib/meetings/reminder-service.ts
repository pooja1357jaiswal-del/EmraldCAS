import type { SupabaseClient } from "@supabase/supabase-js";
import { createFollowUpNotification } from "../follow-ups/notifications-service";
import { DEFAULT_REMINDER_INTERVALS } from "./types";

export async function scheduleMeetingReminders(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  meetingId: string;
  recipientUserId: string | null;
  startAtIso: string;
  intervalsMinutes?: number[];
}) {
  const startMs = new Date(params.startAtIso).getTime();
  if (Number.isNaN(startMs)) return;

  const intervals =
    params.intervalsMinutes && params.intervalsMinutes.length > 0
      ? params.intervalsMinutes
      : [...DEFAULT_REMINDER_INTERVALS];

  // Cancel stale pending reminders before scheduling fresh ones (idempotent on reschedule)
  await params.supabase
    .from("meeting_reminders")
    .update({ status: "cancelled" })
    .eq("meeting_id", params.meetingId)
    .eq("organization_id", params.organizationId)
    .eq("status", "pending");

  const rows = intervals
    .map((mins) => {
      const remindMs = startMs - mins * 60_000;
      if (remindMs <= Date.now()) return null;
      return {
        organization_id: params.organizationId,
        business_unit_id: params.businessUnitId,
        meeting_id: params.meetingId,
        recipient_user_id: params.recipientUserId,
        interval_minutes: mins,
        remind_at: new Date(remindMs).toISOString(),
        channel: "internal",
        status: "pending",
        dedupe_key: `meet_rem:${params.meetingId}:${mins}:${params.startAtIso}`,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  if (rows.length > 0) {
    await params.supabase.from("meeting_reminders").insert(rows);
  }
}

export async function processDueMeetingReminders(params: {
  supabase: SupabaseClient;
  organizationId?: string;
  now?: Date;
}): Promise<{ processedCount: number }> {
  const nowIso = (params.now ?? new Date()).toISOString();
  let query = params.supabase
    .from("meeting_reminders")
    .select(
      "id, organization_id, business_unit_id, meeting_id, recipient_user_id, interval_minutes, remind_at",
    )
    .eq("status", "pending")
    .lte("remind_at", nowIso)
    .limit(50);

  if (params.organizationId) {
    query = query.eq("organization_id", params.organizationId);
  }

  const { data: due } = await query;
  let processedCount = 0;

  for (const rem of (due ?? []) as Array<{
    id: string;
    organization_id: string;
    business_unit_id: string;
    meeting_id: string;
    recipient_user_id: string | null;
    interval_minutes: number;
  }>) {
    const { data: claimed } = await params.supabase
      .from("meeting_reminders")
      .update({ status: "sent", sent_at: nowIso })
      .eq("id", rem.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (!claimed) continue;

    const { data: meeting } = await params.supabase
      .from("meetings")
      .select("title, status, start_at, prospect_id")
      .eq("id", rem.meeting_id)
      .maybeSingle();

    if (!meeting || ["cancelled", "completed", "no_show"].includes(meeting.status)) {
      continue;
    }

    await createFollowUpNotification(params.supabase, {
      organizationId: rem.organization_id,
      businessUnitId: rem.business_unit_id,
      recipientUserId: rem.recipient_user_id,
      prospectId: meeting.prospect_id,
      notificationType: "meeting_upcoming",
      severity: rem.interval_minutes <= 15 ? "urgent" : "info",
      title: `Upcoming meeting in ${rem.interval_minutes} min: ${meeting.title}`,
      body: `Scheduled for ${new Date(meeting.start_at).toLocaleString()}`,
      dedupeKey: `meet_notif:${rem.id}`,
    });

    processedCount += 1;
  }

  return { processedCount };
}
