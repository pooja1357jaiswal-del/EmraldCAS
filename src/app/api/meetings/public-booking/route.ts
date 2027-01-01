import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createFollowUpNotification } from "@/lib/follow-ups/notifications-service";
import { computeAvailableSlots, hasOverlap } from "@/lib/meetings/availability-service";
import { publicBookingSubmissionSchema } from "@/lib/meetings/schemas";

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("slug")?.trim().toLowerCase();
  const dateIso = request.nextUrl.searchParams.get("date")?.trim();

  if (!slug || !dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    return NextResponse.json(
      { error: "Provide valid slug and date (YYYY-MM-DD)." },
      { status: 400 },
    );
  }

  const supabase = getAdminClient();
  if (!supabase) {
    return NextResponse.json(
      {
        error:
          "Public booking service is not configured (missing SUPABASE_SERVICE_ROLE_KEY).",
      },
      { status: 503 },
    );
  }

  const { data: link } = await supabase
    .from("meeting_booking_links")
    .select(
      "id, organization_id, business_unit_id, owner_user_id, title, description, meeting_type, duration_minutes, buffer_before_minutes, buffer_after_minutes, min_notice_hours, max_advance_days, max_meetings_per_day, available_days, timezone, work_start_time, work_end_time, is_active",
    )
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();

  if (!link) {
    return NextResponse.json({ error: "Booking link not found." }, { status: 404 });
  }

  const dayStart = new Date(`${dateIso}T00:00:00.000Z`);
  dayStart.setUTCDate(dayStart.getUTCDate() - 1);
  const dayEnd = new Date(`${dateIso}T23:59:59.999Z`);
  dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);

  const [meetingsRes, rulesRes] = await Promise.all([
    supabase
      .from("meetings")
      .select("start_at, end_at, status")
      .eq("organization_id", link.organization_id)
      .eq("assigned_salesperson", link.owner_user_id)
      .gte("end_at", dayStart.toISOString())
      .lte("start_at", dayEnd.toISOString()),
    supabase
      .from("meeting_availability")
      .select("rule_type, specific_date, blocked_start_at, blocked_end_at")
      .eq("organization_id", link.organization_id)
      .eq("user_id", link.owner_user_id),
  ]);

  const holidays = new Set<string>();
  const blockedRanges: Array<{ startAt: string; endAt: string }> = [];
  for (const r of rulesRes.data ?? []) {
    if ((r.rule_type === "holiday" || r.rule_type === "time_off") && r.specific_date) {
      holidays.add(r.specific_date);
    } else if (r.rule_type === "blocked_slot" && r.blocked_start_at && r.blocked_end_at) {
      blockedRanges.push({ startAt: r.blocked_start_at, endAt: r.blocked_end_at });
    }
  }

  const slots = computeAvailableSlots({
    dateIso,
    durationMinutes: link.duration_minutes,
    bufferBeforeMinutes: link.buffer_before_minutes,
    bufferAfterMinutes: link.buffer_after_minutes,
    minNoticeHours: link.min_notice_hours,
    maxAdvanceDays: link.max_advance_days,
    maxMeetingsPerDay: link.max_meetings_per_day,
    availableDays: (link.available_days as number[]) ?? [1, 2, 3, 4, 5],
    workStartTime: String(link.work_start_time).slice(0, 5),
    workEndTime: String(link.work_end_time).slice(0, 5),
    timezone: link.timezone,
    holidays,
    existingMeetings: (meetingsRes.data ?? []).map((m) => ({
      startAt: m.start_at,
      endAt: m.end_at,
      status: m.status,
    })),
    blockedRanges,
  });

  // Never expose internal CRM records or other prospects' information
  return NextResponse.json({
    title: link.title,
    description: link.description,
    meetingType: link.meeting_type,
    durationMinutes: link.duration_minutes,
    timezone: link.timezone,
    slots,
  });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = publicBookingSubmissionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid booking submission." },
      { status: 400 },
    );
  }

  const supabase = getAdminClient();
  if (!supabase) {
    return NextResponse.json(
      {
        error:
          "Public booking service is not configured (missing SUPABASE_SERVICE_ROLE_KEY).",
      },
      { status: 503 },
    );
  }

  const { data: link } = await supabase
    .from("meeting_booking_links")
    .select("*")
    .eq("slug", parsed.data.slug.toLowerCase())
    .eq("is_active", true)
    .maybeSingle();

  if (!link) {
    return NextResponse.json({ error: "Booking link not found." }, { status: 404 });
  }

  const startDate = new Date(parsed.data.startAt);
  if (Number.isNaN(startDate.getTime())) {
    return NextResponse.json({ error: "Invalid start time." }, { status: 400 });
  }
  const endDate = new Date(startDate.getTime() + link.duration_minutes * 60_000);

  // Server-side minimum notice check
  if (startDate.getTime() < Date.now() + link.min_notice_hours * 3_600_000) {
    return NextResponse.json(
      { error: "Selected slot no longer meets minimum booking notice." },
      { status: 409 },
    );
  }

  // Server-side double-booking check against existing meetings
  const { data: existingMeetings } = await supabase
    .from("meetings")
    .select("start_at, end_at, status")
    .eq("organization_id", link.organization_id)
    .eq("assigned_salesperson", link.owner_user_id)
    .not("status", "in", "(cancelled,no_show)")
    .lt("start_at", endDate.toISOString())
    .gt("end_at", startDate.toISOString());

  const conflict = (existingMeetings ?? []).some((m) =>
    hasOverlap(
      startDate.getTime(),
      endDate.getTime(),
      new Date(m.start_at).getTime() - link.buffer_before_minutes * 60_000,
      new Date(m.end_at).getTime() + link.buffer_after_minutes * 60_000,
    ),
  );
  if (conflict) {
    return NextResponse.json(
      { error: "Selected slot is no longer available. Please pick another time." },
      { status: 409 },
    );
  }

  const { data: created, error } = await supabase
    .from("meeting_booking_requests")
    .insert({
      organization_id: link.organization_id,
      business_unit_id: link.business_unit_id,
      booking_link_id: link.id,
      prospect_name: parsed.data.prospectName,
      business_name: parsed.data.businessName,
      email: parsed.data.email,
      phone: parsed.data.phone || null,
      meeting_type: parsed.data.meetingType,
      description: parsed.data.description || null,
      requested_start_at: startDate.toISOString(),
      requested_end_at: endDate.toISOString(),
      timezone: link.timezone,
      status: "pending",
    })
    .select("id")
    .single();

  if (error || !created) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to save booking request." },
      { status: 500 },
    );
  }

  await createFollowUpNotification(supabase, {
    organizationId: link.organization_id,
    businessUnitId: link.business_unit_id,
    recipientUserId: link.owner_user_id,
    notificationType: "meeting_booking_request",
    severity: "warning",
    title: `New booking request: ${parsed.data.businessName}`,
    body: `${parsed.data.prospectName} requested ${startDate.toLocaleString()} (${link.timezone}).`,
    dedupeKey: `booking_req:${created.id}`,
  });

  return NextResponse.json({
    ok: true,
    requestId: created.id,
    message: "Your meeting request has been submitted and is awaiting confirmation.",
  });
}
