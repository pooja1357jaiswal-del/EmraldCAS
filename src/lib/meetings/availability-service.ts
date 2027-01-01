export interface SlotConfig {
  dateIso: string; // YYYY-MM-DD
  durationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  minNoticeHours: number;
  maxAdvanceDays: number;
  maxMeetingsPerDay: number;
  availableDays: number[]; // 0=Sun..6=Sat
  workStartTime: string; // HH:MM
  workEndTime: string; // HH:MM
  timezone: string;
  holidays?: Set<string>;
  existingMeetings: Array<{ startAt: string; endAt: string; status: string }>;
  blockedRanges?: Array<{ startAt: string; endAt: string }>;
  now?: Date;
}

export interface AvailableSlot {
  startAt: string;
  endAt: string;
  label: string;
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (Number.isFinite(h) ? h : 9) * 60 + (Number.isFinite(m) ? m : 0);
}

function getTimezoneOffsetMs(date: Date, timezone: string): number {
  try {
    const utcDate = new Date(date.toLocaleString("en-US", { timeZone: "UTC" }));
    const tzDate = new Date(date.toLocaleString("en-US", { timeZone: timezone }));
    return tzDate.getTime() - utcDate.getTime();
  } catch {
    return 0;
  }
}

export function localDateTimeToUtc(
  dateIso: string,
  minutesFromMidnight: number,
  timezone: string,
): Date {
  const [year, month, day] = dateIso.split("-").map(Number);
  const h = Math.floor(minutesFromMidnight / 60);
  const m = minutesFromMidnight % 60;
  const roughUtc = new Date(Date.UTC(year, month - 1, day, h, m, 0));
  const offsetMs = getTimezoneOffsetMs(roughUtc, timezone);
  return new Date(roughUtc.getTime() - offsetMs);
}

export function hasOverlap(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
): boolean {
  return startA < endB && endA > startB;
}

export function computeAvailableSlots(config: SlotConfig): AvailableSlot[] {
  const now = config.now ?? new Date();
  const [y, mo, d] = config.dateIso.split("-").map(Number);
  if (!y || !mo || !d) return [];

  const targetDayRef = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0));
  const dayOfWeek = targetDayRef.getUTCDay();
  if (!config.availableDays.includes(dayOfWeek)) return [];
  if (config.holidays?.has(config.dateIso)) return [];

  const maxDateMs = now.getTime() + config.maxAdvanceDays * 86_400_000;
  if (targetDayRef.getTime() > maxDateMs) return [];

  const activeMeetings = config.existingMeetings.filter(
    (m) => !["cancelled", "no_show"].includes(m.status),
  );

  // Respect max meetings per day
  const sameDayMeetings = activeMeetings.filter((m) =>
    m.startAt.startsWith(config.dateIso),
  );
  if (sameDayMeetings.length >= config.maxMeetingsPerDay) return [];

  const workStart = parseMinutes(config.workStartTime);
  const workEnd = parseMinutes(config.workEndTime);
  const minNoticeMs = now.getTime() + config.minNoticeHours * 3_600_000;
  const stepMinutes = Math.max(15, config.durationMinutes);

  const busyIntervals = [
    ...activeMeetings.map((m) => ({
      start: new Date(m.startAt).getTime() - config.bufferBeforeMinutes * 60_000,
      end: new Date(m.endAt).getTime() + config.bufferAfterMinutes * 60_000,
    })),
    ...(config.blockedRanges ?? []).map((b) => ({
      start: new Date(b.startAt).getTime(),
      end: new Date(b.endAt).getTime(),
    })),
  ];

  const slots: AvailableSlot[] = [];
  for (
    let cursor = workStart;
    cursor + config.durationMinutes <= workEnd;
    cursor += stepMinutes
  ) {
    const slotStart = localDateTimeToUtc(
      config.dateIso,
      cursor,
      config.timezone,
    );
    const slotEnd = new Date(
      slotStart.getTime() + config.durationMinutes * 60_000,
    );

    if (slotStart.getTime() < minNoticeMs) continue;

    const conflicts = busyIntervals.some((b) =>
      hasOverlap(slotStart.getTime(), slotEnd.getTime(), b.start, b.end),
    );
    if (conflicts) continue;

    let label: string;
    try {
      label = new Intl.DateTimeFormat("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: config.timezone,
      }).format(slotStart);
    } catch {
      label = `${String(Math.floor(cursor / 60)).padStart(2, "0")}:${String(cursor % 60).padStart(2, "0")}`;
    }

    slots.push({
      startAt: slotStart.toISOString(),
      endAt: slotEnd.toISOString(),
      label,
    });
  }

  return slots;
}
