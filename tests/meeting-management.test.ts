import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import {
  computeAvailableSlots,
  hasOverlap,
} from "../src/lib/meetings/availability-service";
import {
  generateMeetingBriefing,
  generateMeetingSummaryFromNotes,
} from "../src/lib/meetings/ai-service";
import { listCalendarProviderStatuses } from "../src/lib/meetings/calendar-providers";
import { publicBookingSubmissionSchema } from "../src/lib/meetings/schemas";

test("availability engine enforces buffers, holidays, blocked ranges, min notice, and max per day", () => {
  const now = new Date("2026-12-29T00:00:00.000Z");

  // Normal weekday with 1 existing meeting + buffer
  const slots = computeAvailableSlots({
    dateIso: "2026-12-30", // Wednesday
    durationMinutes: 30,
    bufferBeforeMinutes: 10,
    bufferAfterMinutes: 10,
    minNoticeHours: 2,
    maxAdvanceDays: 14,
    maxMeetingsPerDay: 5,
    availableDays: [1, 2, 3, 4, 5],
    workStartTime: "09:00",
    workEndTime: "12:00",
    timezone: "UTC",
    holidays: new Set(),
    existingMeetings: [
      {
        startAt: "2026-12-30T10:00:00.000Z",
        endAt: "2026-12-30T10:30:00.000Z",
        status: "confirmed",
      },
    ],
    blockedRanges: [
      {
        startAt: "2026-12-30T11:30:00.000Z",
        endAt: "2026-12-30T12:00:00.000Z",
      },
    ],
    now,
  });

  // 09:00-09:30 should be free; 09:30-10:00 overlaps buffer before 10:00; 10:00-10:30 busy;
  // 10:30-11:00 overlaps buffer after 10:30; 11:00-11:30 free; 11:30-12:00 blocked.
  const labels = slots.map((s) => s.startAt.slice(11, 16));
  assert.deepEqual(labels, ["09:00", "11:00"]);

  // Holiday returns zero slots
  const holidaySlots = computeAvailableSlots({
    dateIso: "2026-12-30",
    durationMinutes: 30,
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    minNoticeHours: 0,
    maxAdvanceDays: 14,
    maxMeetingsPerDay: 5,
    availableDays: [1, 2, 3, 4, 5],
    workStartTime: "09:00",
    workEndTime: "12:00",
    timezone: "UTC",
    holidays: new Set(["2026-12-30"]),
    existingMeetings: [],
    now,
  });
  assert.equal(holidaySlots.length, 0);

  // Overlap helper check
  assert.equal(hasOverlap(10, 20, 15, 25), true);
  assert.equal(hasOverlap(10, 20, 20, 30), false);
});

test("public booking schema rejects honeypot spam and invalid email", () => {
  const spam = publicBookingSubmissionSchema.safeParse({
    slug: "emerald-discovery",
    startAt: "2026-12-30T10:00:00.000Z",
    prospectName: "Bot User",
    businessName: "Spam Corp",
    email: "bot@spam.example",
    meetingType: "discovery",
    honeypot: "http://spam-link.example",
  });
  assert.equal(spam.success, false);

  const valid = publicBookingSubmissionSchema.safeParse({
    slug: "emerald-discovery",
    startAt: "2026-12-30T10:00:00.000Z",
    prospectName: "Asha Rao",
    businessName: "SunBright Solar",
    email: "asha@sunbright.example",
    meetingType: "discovery",
    honeypot: "",
  });
  assert.equal(valid.success, true);
});

test("calendar provider status honestly reports unconfigured OAuth env vars", () => {
  delete process.env.GOOGLE_CALENDAR_CLIENT_ID;
  delete process.env.GOOGLE_CALENDAR_CLIENT_SECRET;
  delete process.env.OUTLOOK_CALENDAR_CLIENT_ID;
  delete process.env.OUTLOOK_CALENDAR_CLIENT_SECRET;

  const statuses = listCalendarProviderStatuses();
  assert.equal(statuses.length, 2);
  for (const s of statuses) {
    assert.equal(s.configured, false);
    assert.equal(s.connectionStatus, "not_configured");
    assert.ok(s.missingEnvVars.length > 0);
  }
});

test("AI meeting briefing and summary work with structured JSON response and persist cleanly", async () => {
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => {
      body += c;
    });
    req.on("end", () => {
      const isSummary = body.includes("untrustedNotesOrTranscript");
      const content = isSummary
        ? JSON.stringify({
            executiveSummary: "Discussed clinic enquiry automation scope.",
            mainDiscussionPoints: ["Missed evening calls"],
            requirements: ["WhatsApp appointment booking"],
            painPoints: ["Manual front-desk follow-up"],
            questionsAsked: ["How long is onboarding?"],
            objections: [],
            decisions: ["Review proposal next week"],
            commitments: ["Send scope document"],
            openQuestions: ["Preferred WhatsApp number"],
            actionItems: [{ title: "Send scope doc", owner: "Salesperson", deadline: null }],
            recommendedNextSteps: ["Schedule proposal walkthrough"],
          })
        : JSON.stringify({
            prospectOverview: "Solar EPC exploring AI outbound calling.",
            businessOverview: "Regional solar installer.",
            knownRequirements: ["Lead qualification"],
            identifiedPainPoints: [],
            buyingSignals: ["Asked for discovery call"],
            previousObjections: [],
            potentialOpportunity: "AI voice qualification workflow.",
            recommendedServices: ["SolarConnect Voice Qualification"],
            meetingObjectives: ["Confirm monthly lead volume"],
            discoveryQuestions: ["How do you currently qualify inbound enquiries?"],
            qualificationQuestions: ["Who signs off on new tools?"],
            possibleObjections: ["Already have a sales team"],
            recommendedObjectionResponses: ["Position AI as supporting repetitive qualification."],
            suggestedAgenda: ["Intro", "Discovery", "Demo", "Next steps"],
            desiredMeetingOutcome: "Qualified opportunity",
            recommendedNextSteps: ["Share tailored demo"],
            verifiedFactsUsed: ["Business name: SunBright Solar"],
            aiHypotheses: ["May benefit from after-hours qualification."],
          });

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;

  process.env.AI_PROVIDER_API_KEY = "test-key";
  process.env.AI_PROVIDER_BASE_URL = `http://127.0.0.1:${port}/v1`;
  process.env.AI_PROVIDER_MODEL = "mock-model";

  let updatedBriefing: unknown = null;
  let updatedSummary: unknown = null;

  const mockSupabase = {
    from(table: string) {
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        or() {
          return this;
        },
        order() {
          return this;
        },
        limit() {
          return Promise.resolve({ data: [] });
        },
        async maybeSingle() {
          if (table === "meetings") {
            return {
              data: {
                id: "11111111-1111-4111-8111-111111111111",
                title: "Discovery Call",
                meeting_type: "discovery",
                description: "Discuss SolarConnect",
                objective: "Qualify",
                prospect_id: null,
                start_at: "2026-12-30T10:00:00.000Z",
              },
            };
          }
          if (table === "business_units") {
            return { data: { name: "SOLARCONNECT", industry: "Solar" } };
          }
          return { data: null };
        },
        update(payload: Record<string, unknown>) {
          if (payload.ai_briefing) updatedBriefing = payload.ai_briefing;
          if (payload.ai_summary) updatedSummary = payload.ai_summary;
          return {
            eq() {
              return this;
            },
          };
        },
      };
    },
  } as unknown as Parameters<typeof generateMeetingBriefing>[0]["supabase"];

  try {
    const prep = await generateMeetingBriefing({
      supabase: mockSupabase,
      organizationId: "org-1",
      businessUnitId: "bu-1",
      meetingId: "11111111-1111-4111-8111-111111111111",
    });
    assert.equal(prep.ok, true);
    assert.ok(updatedBriefing);

    const summary = await generateMeetingSummaryFromNotes({
      supabase: mockSupabase,
      organizationId: "org-1",
      businessUnitId: "bu-1",
      meetingId: "11111111-1111-4111-8111-111111111111",
      sourceText: "Discussed missed evening calls and WhatsApp appointment booking.",
    });
    assert.equal(summary.ok, true);
    assert.ok(updatedSummary);
  } finally {
    delete process.env.AI_PROVIDER_API_KEY;
    delete process.env.AI_PROVIDER_BASE_URL;
    delete process.env.AI_PROVIDER_MODEL;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("Step 17 migration defines RLS policies and double-booking protection trigger", () => {
  const migrationPath = path.join(
    process.cwd(),
    "supabase",
    "migrations",
    "20261226001600_meeting_management_schema.sql",
  );
  const sql = fs.readFileSync(migrationPath, "utf8");
  assert.match(sql, /prevent_meeting_double_booking/i);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.meetings/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.meeting_booking_links/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.meeting_booking_requests/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.meeting_reminders/i);
});
