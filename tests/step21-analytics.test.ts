import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  aggregateAnalyticsSnapshot,
  toAnalyticsCsv,
  type AnalyticsRawDataset,
} from "../src/lib/analytics/engine";
import {
  analyticsFilterSchema,
  resolveDateBounds,
} from "../src/lib/analytics/filters";

const sampleDataset: AnalyticsRawDataset = {
  businessProfiles: [
    { id: "bp-1", name: "Agency Profile", currency: "INR", status: "active" },
    { id: "bp-2", name: "Global SaaS", currency: "USD", status: "active" },
  ],
  prospects: [
    {
      id: "p-1",
      business_unit_id: "bp-1",
      business_name: "Acme Clinic",
      industry: "Healthcare",
      country: "India",
      source: "google_places",
      qualification_status: "qualified",
      lead_score: 82,
      assigned_to: "u-1",
      created_at: "2026-12-20T10:00:00.000Z",
    },
    {
      id: "p-2",
      business_unit_id: "bp-2",
      business_name: "Skyline Solar",
      industry: "Solar",
      country: "USA",
      source: "manual",
      qualification_status: "converted",
      lead_score: 90,
      assigned_to: "u-2",
      created_at: "2026-12-25T10:00:00.000Z",
    },
  ],
  outreachMessages: [
    {
      id: "m-1",
      business_unit_id: "bp-1",
      channel: "email",
      direction: "outbound",
      status: "draft",
      generation_mode: "ai",
      approved_at: null,
      sent_at: null,
      delivered_at: null,
      replied_at: null,
      opted_out_at: null,
      created_at: "2026-12-21T10:00:00.000Z",
    },
    {
      id: "m-2",
      business_unit_id: "bp-2",
      channel: "whatsapp",
      direction: "outbound",
      status: "delivered",
      generation_mode: "ai",
      approved_at: "2026-12-25T11:00:00.000Z",
      sent_at: "2026-12-25T11:05:00.000Z",
      delivered_at: "2026-12-25T11:05:10.000Z",
      replied_at: "2026-12-25T12:00:00.000Z",
      opted_out_at: null,
      created_at: "2026-12-25T11:00:00.000Z",
    },
  ],
  followUpTasks: [
    {
      id: "f-1",
      business_unit_id: "bp-1",
      assigned_to: "u-1",
      status: "completed",
      completed_at: "2026-12-22T10:00:00.000Z",
      created_at: "2026-12-21T10:00:00.000Z",
    },
  ],
  conversations: [
    {
      id: "c-1",
      business_unit_id: "bp-2",
      assigned_salesperson: "u-2",
      channel: "whatsapp",
      status: "open",
      intent: "interested",
      meeting_requested: true,
      created_at: "2026-12-25T12:05:00.000Z",
    },
  ],
  meetings: [
    {
      id: "mt-1",
      business_unit_id: "bp-2",
      assigned_salesperson: "u-2",
      status: "completed",
      outcome: "qualified_opportunity",
      deal_id: "d-2",
      start_at: "2026-12-26T10:00:00.000Z",
      created_at: "2026-12-25T13:00:00.000Z",
    },
  ],
  deals: [
    {
      id: "d-1",
      business_unit_id: "bp-1",
      pipeline_stage_id: "s-1",
      title: "Clinic Deal",
      estimated_value: 50000,
      final_agreed_value: null,
      currency: "INR",
      probability: 40,
      status: "open",
      assigned_to: "u-1",
      source: "google_places",
      expected_close_date: "2027-01-15",
      actual_close_date: null,
      created_at: "2026-12-22T10:00:00.000Z",
    },
    {
      id: "d-2",
      business_unit_id: "bp-2",
      pipeline_stage_id: "s-2",
      title: "Solar SaaS Deal",
      estimated_value: 2000,
      final_agreed_value: 2000,
      currency: "USD",
      probability: 100,
      status: "won",
      assigned_to: "u-2",
      source: "manual",
      expected_close_date: "2026-12-30",
      actual_close_date: "2026-12-28",
      created_at: "2026-12-25T14:00:00.000Z",
    },
  ],
  pipelineStages: [
    { id: "s-1", business_unit_id: "bp-1", name: "Qualified", position: 1, outcome_type: null },
    { id: "s-2", business_unit_id: "bp-2", name: "Closed Won", position: 7, outcome_type: "won" },
  ],
  proposals: [
    { id: "pr-1", business_unit_id: "bp-2", status: "accepted", currency: "USD", grand_total: 2000, created_at: "2026-12-27T10:00:00.000Z" },
  ],
  invoices: [
    { id: "inv-1", business_unit_id: "bp-2", status: "partially_paid", currency: "USD", total_amount: 2000, amount_paid: 1000, outstanding_balance: 1000, invoice_date: "2026-12-28" },
  ],
  refunds: [],
  workflows: [
    { id: "wf-1", business_unit_id: "bp-1", name: "Lead Import", category: "Acquisition", last_status: "succeeded", last_execution_at: "2026-12-28T10:00:00.000Z", last_error: null },
  ],
  executions: [
    { id: "ex-1", business_unit_id: "bp-1", workflow_id: "wf-1", status: "succeeded", attempt_count: 2, error_message: null, started_at: "2026-12-28T10:00:00.000Z", completed_at: "2026-12-28T10:00:02.000Z" },
  ],
  members: [
    { user_id: "u-1", role: "sales" },
    { user_id: "u-2", role: "manager" },
  ],
};

test("analytics engine computes accurate executive metrics, separates drafts from sent, and isolates currencies", () => {
  const now = new Date("2026-12-31T09:00:00.000Z");
  const filters = analyticsFilterSchema.parse({ preset: "last_30_days", scope: "organization" });
  const snap = aggregateAnalyticsSnapshot(sampleDataset, filters, now);

  assert.equal(snap.executive.totalLeads, 2);
  assert.equal(snap.executive.qualifiedLeads, 1);
  assert.equal(snap.executive.dealsWon, 1);
  assert.equal(snap.executive.followUpCompletionRate, 100);
  assert.equal(snap.executive.proposalsAccepted, 1);

  // Draft email must NOT count as sent
  const emailRow = snap.outreachByChannel.find((r) => r.channel === "email")!;
  assert.equal(emailRow.drafted, 1);
  assert.equal(emailRow.sent, 0);

  const waRow = snap.outreachByChannel.find((r) => r.channel === "whatsapp")!;
  assert.equal(waRow.sent, 1);
  assert.equal(waRow.delivered, 1);
  assert.equal(waRow.replied, 1);

  // Currencies strictly isolated (INR and USD never summed)
  assert.equal(snap.forecastByCurrency.length, 2);
  const usdFin = snap.financeByCurrency.find((f) => f.currency === "USD")!;
  assert.equal(usdFin.totalInvoiced, "2000.00");
  assert.equal(usdFin.totalCollected, "1000.00");
  assert.equal(usdFin.outstandingReceivables, "1000.00");
});

test("business profile scope filter isolates metrics to a single profile", () => {
  const now = new Date("2026-12-31T09:00:00.000Z");
  const filters = analyticsFilterSchema.parse({
    preset: "last_30_days",
    scope: "business_profile",
    businessProfileId: "bp-1",
  });
  const snap = aggregateAnalyticsSnapshot(sampleDataset, filters, now);
  assert.equal(snap.executive.totalLeads, 1);
  assert.equal(snap.executive.dealsWon, 0);
  assert.equal(snap.executive.avgSalesCycleDays, null);
});

test("date bounds & CSV escaping handle presets and special characters safely", () => {
  const now = new Date("2026-12-31T10:00:00.000Z");
  const today = resolveDateBounds({ preset: "today", from: "", to: "" }, now);
  assert.equal(today.startIso, "2026-12-31T00:00:00.000Z");
  assert.equal(today.endIso, "2026-12-31T23:59:59.999Z");

  const csv = toAnalyticsCsv(["Name", "Notes"], [["Acme, Inc.", 'Said "Yes"']]);
  assert.equal(csv, 'Name,Notes\r\n"Acme, Inc.","Said ""Yes"""');
});

test("Step 21 migration creates non-destructive indexes", () => {
  const sql = fs.readFileSync(
    path.join(process.cwd(), "supabase", "migrations", "20261226002100_analytics_indexes.sql"),
    "utf8",
  );
  assert.match(sql, /CREATE INDEX IF NOT EXISTS prospects_org_created_idx/i);
  assert.match(sql, /CREATE INDEX IF NOT EXISTS invoices_org_date_idx/i);
});
