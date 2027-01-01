import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { generateAiFollowUpDraft } from "../src/lib/follow-ups/ai-generator";
import { processInboundProspectReply, stopSequencesForProspect } from "../src/lib/follow-ups/reply-service";
import { runFollowUpScheduler } from "../src/lib/follow-ups/scheduler-service";
import {
  computeBusinessScheduledAt,
  enrollProspectInSequence,
  pauseOrResumeEnrollment,
} from "../src/lib/follow-ups/sequence-service";
import { getStarterSequencesForBusinessUnit } from "../src/lib/follow-ups/types";
import { processApprovalDecisions } from "../src/lib/outreach/approval-service";
import {
  recordProviderWebhookEvent,
  saveOutreachDraft,
} from "../src/lib/outreach/outreach-service";

type TableRows = Record<string, Array<Record<string, unknown>>>;

function createFollowUpMockSupabase(seed: Partial<TableRows> = {}) {
  const db: TableRows = {
    business_units: [],
    prospects: [],
    contacts: [],
    prospect_research_reports: [],
    prospect_research_findings: [],
    prospect_service_recommendations: [],
    services: [],
    knowledge_documents: [],
    objection_library: [],
    activities: [],
    ai_usage_logs: [],
    outreach_campaigns: [],
    outreach_messages: [],
    outreach_approvals: [],
    outreach_events: [],
    communication_preferences: [],
    prospect_preferences: [],
    outreach_compliance_settings: [],
    follow_up_sequences: [],
    follow_up_sequence_steps: [],
    follow_up_enrollments: [],
    follow_up_tasks: [],
    follow_up_execution_logs: [],
    follow_up_notifications: [],
    follow_up_holidays: [],
    ...seed,
  };

  let idCounter = 1;
  const nextId = () =>
    `20000000-0000-4000-8000-${String(idCounter++).padStart(12, "0")}`;

  function matchSingle(row: Record<string, unknown>, cond: string): boolean {
    if (cond.includes(".eq.")) {
      const [c, v] = cond.split(".eq.");
      return String(row[c] ?? "") === v;
    }
    if (cond.includes(".is.null")) {
      const c = cond.split(".is.null")[0];
      return (row[c] ?? null) === null;
    }
    return true;
  }

  function makeQuery(table: string) {
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    let limitCount: number | null = null;
    let isHead = false;
    let op: "select" | "insert" | "update" | "delete" | "upsert" = "select";
    let payloadData: unknown = null;

    const api = {
      select(_cols?: string, opts?: { count?: string; head?: boolean }) {
        if (op === "select") isHead = Boolean(opts?.head);
        return api;
      },
      insert(rows: Record<string, unknown> | Array<Record<string, unknown>>) {
        op = "insert";
        payloadData = rows;
        return api;
      },
      update(patch: Record<string, unknown>) {
        op = "update";
        payloadData = patch;
        return api;
      },
      upsert(rows: Record<string, unknown>) {
        op = "upsert";
        payloadData = rows;
        return api;
      },
      delete() {
        op = "delete";
        return api;
      },
      eq(col: string, val: unknown) {
        filters.push((row) => row[col] === val);
        return api;
      },
      in(col: string, vals: unknown[]) {
        filters.push((row) => vals.includes(row[col]));
        return api;
      },
      is(col: string, val: unknown) {
        filters.push((row) => (row[col] ?? null) === val);
        return api;
      },
      lte(col: string, val: unknown) {
        filters.push((row) => String(row[col] ?? "") <= String(val));
        return api;
      },
      gte(col: string, val: unknown) {
        filters.push((row) => String(row[col] ?? "") >= String(val));
        return api;
      },
      or(expr: string) {
        filters.push((row) => {
          const parts = expr.split(",");
          return parts.some((part) => {
            if (part.startsWith("and(") && part.endsWith(")")) {
              return part
                .slice(4, -1)
                .split(",")
                .every((sub) => matchSingle(row, sub));
            }
            return matchSingle(row, part);
          });
        });
        return api;
      },
      order() {
        return api;
      },
      limit(n: number) {
        limitCount = n;
        return api;
      },
      async single() {
        const res = await exec();
        const first = Array.isArray(res.data) ? res.data[0] : res.data;
        return { data: first ?? null, error: res.error };
      },
      async maybeSingle() {
        const res = await exec();
        const first = Array.isArray(res.data) ? res.data[0] : res.data;
        return { data: first ?? null, error: res.error };
      },
      then<TResult1 = unknown, TResult2 = never>(
        onfulfilled?:
          | ((value: {
              data: unknown;
              error: null;
              count?: number;
            }) => TResult1 | PromiseLike<TResult1>)
          | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
      ) {
        return exec().then(onfulfilled, onrejected);
      },
    };

    async function exec(): Promise<{ data: unknown; error: null; count?: number }> {
      const rows = db[table] ?? [];
      const matches = () => rows.filter((r) => filters.every((fn) => fn(r)));

      if (op === "insert") {
        const items = Array.isArray(payloadData) ? payloadData : [payloadData];
        const inserted = items.map((item) => {
          const row = {
            id: nextId(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            ...(item as Record<string, unknown>),
          };
          rows.push(row);
          return row;
        });
        return { data: inserted, error: null };
      }

      if (op === "update") {
        const matched = matches();
        for (const r of matched) {
          Object.assign(r, payloadData, { updated_at: new Date().toISOString() });
        }
        return { data: matched, error: null };
      }

      if (op === "delete") {
        db[table] = rows.filter((r) => !filters.every((fn) => fn(r)));
        return { data: [], error: null };
      }

      if (op === "upsert") {
        const item = payloadData as Record<string, unknown>;
        const row = { id: nextId(), ...item };
        rows.push(row);
        return { data: [row], error: null };
      }

      const matched = matches();
      const sliced = limitCount != null ? matched.slice(0, limitCount) : matched;
      return {
        data: isHead ? null : sliced,
        error: null,
        count: matched.length,
      };
    }

    return api;
  }

  return {
    db,
    from: (table: string) => makeQuery(table),
    rpc: async () => ({ data: [], error: null }),
  };
}

test("Business-day and holiday scheduler skips weekends & configured holidays, and BU starter sequences cover all 3 units", () => {
  // Saturday 2026-12-26 + 0 offset + holiday on Monday 2026-12-28 -> Tuesday 2026-12-29
  const saturday = new Date("2026-12-26T10:00:00Z");
  const holidays = new Set(["2026-12-28"]);
  const nextBizDay = computeBusinessScheduledAt({
    baseDate: saturday,
    dayOffset: 0,
    delayHours: 0,
    timezone: "UTC",
    respectBusinessDays: true,
    holidayDates: holidays,
  });
  assert.equal(nextBizDay.toISOString().slice(0, 10), "2026-12-29");

  assert.ok(getStarterSequencesForBusinessUnit("emerald-technologies")[0].steps.length === 6);
  assert.ok(getStarterSequencesForBusinessUnit("solarconnect")[0].steps.length === 6);
  assert.ok(getStarterSequencesForBusinessUnit("autoclinic")[0].steps.length === 6);
});

test("1-16. Follow-Up Automation Engine: eligibility, duplicate prevention, approval gating, edit invalidation, scheduler atomic locking, reply pause, opt-out stop, and cross-org isolation", async () => {
  const orgA = "11111111-1111-4111-8111-111111111111";
  const orgB = "22222222-2222-4222-8222-222222222222";
  const buAuto = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const prospectId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const contactId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const userSales = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const userManager = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

  let emailRequestsCount = 0;
  const failEmailProvider = false;

  const mockServer = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);

    if (req.url === "/v1/chat/completions") {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const sys = String(body.messages?.[0]?.content ?? "");
      if (sys.includes("Classify the genuine prospect reply")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    classification: "meeting_requested",
                    summary: "Clinic director asked for a demo tomorrow at 3 PM.",
                  }),
                },
              },
            ],
          }),
        );
        return;
      }

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  subject: "Follow-up: SmileCare Dental reception automation",
                  body: "Hi Dr. Rao, following up on how SmileCare Dental handles after-hours patient calls.",
                  voiceScript: null,
                  verifiedContextUsed: ["Business: SmileCare Dental", "City: Bengaluru"],
                  aiHypothesesOrSuggestions: ["Missed evening calls may delay patient bookings."],
                  evidenceGaps: [],
                }),
              },
            },
          ],
          usage: { prompt_tokens: 140, completion_tokens: 60 },
        }),
      );
      return;
    }

    // Mock Resend endpoint? Note: EmailOutreachProvider posts to api.resend.com, so for unit testing without live external network we test provider failure + manual confirmation / mock fetch!
    emailRequestsCount += 1;
    if (failEmailProvider) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "Simulated provider outage" }));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ id: `resend_${emailRequestsCount}` }));
  });

  await new Promise<void>((resolve) => mockServer.listen(0, "127.0.0.1", resolve));
  const addr = mockServer.address();
  assert.ok(addr && typeof addr === "object");

  const prevEnv = {
    AI_PROVIDER_API_KEY: process.env.AI_PROVIDER_API_KEY,
    AI_PROVIDER_BASE_URL: process.env.AI_PROVIDER_BASE_URL,
    AI_PROVIDER_MODEL: process.env.AI_PROVIDER_MODEL,
  };
  process.env.AI_PROVIDER_API_KEY = "test-key";
  process.env.AI_PROVIDER_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;
  process.env.AI_PROVIDER_MODEL = "gpt-4o-mini";

  try {
    const pastIso = new Date(Date.now() - 3 * 3_600_000).toISOString();
    const supabase = createFollowUpMockSupabase({
      business_units: [
        {
          id: buAuto,
          organization_id: orgA,
          name: "AUTOCLINIC",
          slug: "autoclinic",
          industry: "Healthcare",
          description: null,
        },
      ],
      prospects: [
        {
          id: prospectId,
          organization_id: orgA,
          business_unit_id: buAuto,
          business_name: "SmileCare Dental",
          industry: "Dental Clinic",
          city: "Bengaluru",
          country: "India",
          email: "dr.rao@smilecare.example",
          phone: "+919988776655",
          lead_score: 88,
          qualification_status: "qualified",
          assigned_to: userSales,
          archived_at: null,
        },
      ],
      contacts: [
        {
          id: contactId,
          organization_id: orgA,
          business_unit_id: buAuto,
          prospect_id: prospectId,
          full_name: "Dr. Ananya Rao",
          designation: "Clinic Director",
          email: "dr.rao@smilecare.example",
          phone: "+919988776655",
          is_primary: true,
        },
      ],
      outreach_compliance_settings: [
        {
          organization_id: orgA,
          default_country_code: "IN",
          enforce_explicit_consent: true,
          enforce_trai_dnd_india: true,
          enforce_dpdp_notice: true,
          daily_org_limit: 100,
          hourly_org_limit: 25,
          per_prospect_cooldown_hours: 0,
          quiet_hours_start: 2,
          quiet_hours_end: 3,
          timezone: "UTC",
        },
      ],
      follow_up_sequences: [
        {
          id: "seq-1",
          organization_id: orgA,
          business_unit_id: buAuto,
          name: "AutoClinic Dental Cadence",
          channel: "email",
          approval_policy: "approve_every_message",
          stop_conditions: { stopOnReply: true, stopOnOptOut: true, stopOnConversion: true },
          respect_business_days: false,
          timezone: "UTC",
          is_active: true,
        },
      ],
      follow_up_sequence_steps: [
        {
          id: "step-1",
          organization_id: orgA,
          business_unit_id: buAuto,
          sequence_id: "seq-1",
          step_order: 1,
          day_offset: 0,
          delay_hours: 0,
          title: "Day 0 — Initial email",
          objective: "Open conversation",
          channel: "email",
          approach: "consultative",
          requires_approval: true,
        },
        {
          id: "step-2",
          organization_id: orgA,
          business_unit_id: buAuto,
          sequence_id: "seq-1",
          step_order: 2,
          day_offset: 2,
          delay_hours: 0,
          title: "Day 2 — Value follow-up",
          objective: "Explain missed call recovery",
          channel: "email",
          approach: "value_focused",
          requires_approval: true,
        },
      ],
    });

    // 6. Prospect CANNOT enroll without communication consent
    const ineligibleEnroll = await enrollProspectInSequence({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buAuto,
      sequenceId: "seq-1",
      prospectId,
      contactId,
      assignedSalesperson: userSales,
      userId: userSales,
      startAt: new Date(pastIso),
      bypassQuietHours: true,
    });
    assert.equal(ineligibleEnroll.ok, false);
    assert.equal(!ineligibleEnroll.ok && ineligibleEnroll.statusCode, 422);

    // Grant valid consent
    supabase.db.communication_preferences.push({
      id: "pref-auto-1",
      organization_id: orgA,
      business_unit_id: buAuto,
      prospect_id: prospectId,
      contact_id: contactId,
      channel: "email",
      consent_status: "granted",
      lawful_basis: "explicit_consent",
      consent_source: "Clinic enquiry form",
      opted_out: false,
      suppressed: false,
      country_code: "IN",
      trai_dnd_checked: true,
      dpdp_notice_provided: true,
    });

    // Now enrollment succeeds & creates 2 step tasks
    const enrolled = await enrollProspectInSequence({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buAuto,
      sequenceId: "seq-1",
      prospectId,
      contactId,
      assignedSalesperson: userSales,
      userId: userSales,
      startAt: new Date(pastIso),
      bypassQuietHours: true,
    });
    assert.equal(enrolled.ok, true);
    assert.equal(enrolled.ok && enrolled.scheduledTasksCount, 2);

    // 7. Duplicate enrollment MUST be prevented
    const dupEnroll = await enrollProspectInSequence({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buAuto,
      sequenceId: "seq-1",
      prospectId,
      contactId,
      assignedSalesperson: userSales,
      userId: userSales,
      bypassQuietHours: true,
    });
    assert.equal(dupEnroll.ok, false);
    assert.equal(!dupEnroll.ok && dupEnroll.statusCode, 409);

    // 10. Scheduler run on unapproved due task MUST NOT send; prepares draft & blocks for human approval!
    const pass1 = await runFollowUpScheduler({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buAuto,
    });
    assert.equal(pass1.dispatchedCount, 0);
    assert.ok(pass1.approvalBlockedCount >= 1);
    const step1Task = supabase.db.follow_up_tasks[0];
    assert.equal(step1Task.status, "pending_approval");
    assert.ok(step1Task.outreach_message_id);

    // 11. Approve linked outreach message, then edit it -> verify approval invalidates on both message and task!
    const approveStep1 = await processApprovalDecisions({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buAuto,
      actorId: userManager,
      actorRole: "manager",
      messageIds: [String(step1Task.outreach_message_id)],
      decision: "approve",
    });
    assert.equal(approveStep1.ok, true);
    assert.equal(step1Task.approval_status, "approved");

    const editAfterApprove = await saveOutreachDraft({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buAuto,
      userId: userSales,
      messageId: String(step1Task.outreach_message_id),
      prospectId,
      contactId,
      channel: "email",
      subject: "Edited subject after approval",
      body: "Edited body — must invalidate approval on follow-up task too",
      tone: "consultative",
    });
    assert.equal(editAfterApprove.ok && editAfterApprove.approvalInvalidated, true);
    assert.equal(step1Task.approval_status, "draft");

    // Re-approve, then test failed provider send recording (no email provider configured -> graceful failed record!)
    await processApprovalDecisions({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buAuto,
      actorId: userManager,
      actorRole: "manager",
      messageIds: [String(step1Task.outreach_message_id)],
      decision: "approve",
    });

    // 13. Failed provider send (no EMAIL_PROVIDER_API_KEY configured) is recorded cleanly without fake success
    const passFail = await runFollowUpScheduler({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buAuto,
    });
    assert.equal(passFail.dispatchedCount, 0);
    assert.ok(passFail.retriedScheduledCount >= 1 || passFail.failedCount >= 1);
    assert.equal(step1Task.status, "failed");
    assert.ok(step1Task.failure_reason);

    // 12 & 14. Pre-locked task cannot be double-processed by a second worker
    step1Task.status = "approved";
    step1Task.locked_at = new Date().toISOString();
    step1Task.worker_lock_id = "other-worker";
    const passLocked = await runFollowUpScheduler({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buAuto,
    });
    assert.equal(passLocked.claimedCount, 0);
    step1Task.locked_at = null;
    step1Task.worker_lock_id = null;

    // 2. Cross-organization scheduler scope: Org B sees 0 tasks from Org A
    const passOrgB = await runFollowUpScheduler({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgB,
    });
    assert.equal(passOrgB.claimedCount, 0);

    // AI Follow-Up Generator test (verified context vs AI suggestions)
    const aiFollowUp = await generateAiFollowUpDraft({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnit: {
        id: buAuto,
        name: "AUTOCLINIC",
        slug: "autoclinic",
        industry: "Healthcare",
        description: null,
      },
      userId: userSales,
      prospectId,
      contactId,
      channel: "email",
      approach: "meeting_focused",
      tone: "consultative",
      mode: "generate",
    });
    assert.equal(aiFollowUp.ok, true);
    assert.ok(aiFollowUp.ok && aiFollowUp.verifiedContextUsed.length > 0);

    // 8. Genuine reply pauses active sequence & cancels unsent tasks + AI classifies reply
    const replyRes = await processInboundProspectReply({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buAuto,
      prospectId,
      contactId,
      relatedOutboundMessageId: String(step1Task.outreach_message_id),
      channel: "email",
      replyText: "Yes, please send a calendar link for tomorrow at 3 PM.",
      useAiClassification: true,
      actorId: userSales,
    });
    assert.equal(replyRes.classification, "meeting_requested");
    assert.equal(replyRes.stoppedEnrollments, 1);
    assert.ok(replyRes.cancelledTasks >= 1);
    assert.equal(supabase.db.follow_up_enrollments[0].status, "stopped_reply");
    assert.ok(
      supabase.db.follow_up_notifications.some(
        (n) => n.notification_type === "meeting_requested",
      ),
    );

    // 9. Pause/Resume + Opt-out immediately stops sequences & cancels tasks
    assert.ok(enrolled.ok);
    supabase.db.follow_up_enrollments.push({
      id: "enr-optout",
      organization_id: orgA,
      business_unit_id: buAuto,
      sequence_id: "seq-1",
      prospect_id: prospectId,
      status: "active",
    });
    supabase.db.follow_up_tasks.push({
      id: "task-optout",
      organization_id: orgA,
      business_unit_id: buAuto,
      prospect_id: prospectId,
      enrollment_id: "enr-optout",
      title: "Pending step",
      channel: "email",
      status: "pending",
      scheduled_at: new Date(Date.now() + 86_400_000).toISOString(),
    });

    const optStop = await stopSequencesForProspect({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buAuto,
      prospectId,
      reason: "stopped_opt_out",
      note: "Prospect opted out",
    });
    assert.equal(optStop.stoppedEnrollments, 1);
    assert.equal(
      supabase.db.follow_up_tasks.find((t) => t.id === "task-optout")?.status,
      "cancelled",
    );

    // Verify pauseOrResumeEnrollment on a paused enrollment
    supabase.db.follow_up_enrollments.push({
      id: "enr-pause",
      organization_id: orgA,
      business_unit_id: buAuto,
      sequence_id: "seq-1",
      prospect_id: prospectId,
      status: "active",
    });
    const pauseRes = await pauseOrResumeEnrollment({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buAuto,
      enrollmentId: "enr-pause",
      action: "pause",
      actorId: userSales,
    });
    assert.equal(pauseRes.ok, true);
    const resumeRes = await pauseOrResumeEnrollment({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      organizationId: orgA,
      businessUnitId: buAuto,
      enrollmentId: "enr-pause",
      action: "resume",
      actorId: userSales,
    });
    assert.equal(resumeRes.ok, true);

    // Webhook reply hook integration check
    supabase.db.outreach_messages.push({
      id: "msg-webhook-1",
      organization_id: orgA,
      business_unit_id: buAuto,
      prospect_id: prospectId,
      contact_id: contactId,
      channel: "whatsapp",
      provider_message_id: "wamid_123",
      status: "sent",
    });
    const whRes = await recordProviderWebhookEvent({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: supabase as any,
      provider: "whatsapp_cloud",
      providerEventId: "evt_wh_reply_1",
      providerMessageId: "wamid_123",
      eventType: "replied",
      payload: { text: "Please call me tomorrow morning." },
    });
    assert.equal(whRes.ok, true);
    assert.equal(supabase.db.follow_up_enrollments.find((e) => e.id === "enr-pause")?.status, "stopped_reply");

    // Verify SQL migration schema & RLS constraints
    const sql = readFileSync(
      path.join(
        process.cwd(),
        "supabase/migrations/20261226001400_follow_up_automation_schema.sql",
      ),
      "utf8",
    );
    assert.match(sql, /follow_up_enrollments_active_unique_idx/);
    assert.match(sql, /follow_up_tasks_enrollment_step_unique_idx/);
    assert.match(sql, /follow_up_tasks_scheduler_due_idx/);
    assert.match(sql, /is_org_member\(organization_id\)/);
  } finally {
    Object.assign(process.env, prevEnv);
    mockServer.close();
  }
});
