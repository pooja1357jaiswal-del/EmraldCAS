import type { SupabaseClient } from "@supabase/supabase-js";
import { computeForecastByCurrency, fromMinorUnits, toMinorUnits } from "../deals/money";
import { computeFinanceSummaryByCurrency } from "../finance/tax-invoice";
import { isWithinBounds, resolveDateBounds, type AnalyticsFilters } from "./filters";

export interface AnalyticsRawDataset {
  businessProfiles: Array<{ id: string; name: string; currency: string; status: string }>;
  prospects: Array<{
    id: string;
    business_unit_id: string;
    business_name: string;
    industry: string | null;
    country: string | null;
    source: string | null;
    qualification_status: string;
    lead_score: number;
    assigned_to: string | null;
    created_at: string;
  }>;
  outreachMessages: Array<{
    id: string;
    business_unit_id: string;
    channel: string;
    direction: string;
    status: string;
    generation_mode: string | null;
    approved_at: string | null;
    sent_at: string | null;
    delivered_at: string | null;
    replied_at: string | null;
    opted_out_at: string | null;
    created_at: string;
  }>;
  followUpTasks: Array<{
    id: string;
    business_unit_id: string;
    assigned_to: string | null;
    status: string;
    completed_at: string | null;
    created_at: string;
  }>;
  conversations: Array<{
    id: string;
    business_unit_id: string;
    assigned_salesperson: string | null;
    channel: string;
    status: string;
    intent: string | null;
    meeting_requested: boolean;
    created_at: string;
  }>;
  meetings: Array<{
    id: string;
    business_unit_id: string;
    assigned_salesperson: string | null;
    status: string;
    outcome: string | null;
    deal_id: string | null;
    start_at: string;
    created_at: string;
  }>;
  deals: Array<{
    id: string;
    business_unit_id: string;
    pipeline_stage_id: string;
    title: string;
    estimated_value: number | string | null;
    final_agreed_value: number | string | null;
    currency: string;
    probability: number;
    status: string;
    assigned_to: string | null;
    source: string | null;
    expected_close_date: string | null;
    actual_close_date: string | null;
    created_at: string;
  }>;
  pipelineStages: Array<{
    id: string;
    business_unit_id: string;
    name: string;
    position: number;
    outcome_type: string | null;
  }>;
  proposals: Array<{
    id: string;
    business_unit_id: string;
    status: string;
    currency: string;
    grand_total: number | string;
    created_at: string;
  }>;
  invoices: Array<{
    id: string;
    business_unit_id: string;
    status: string;
    currency: string;
    total_amount: number | string;
    amount_paid: number | string;
    outstanding_balance: number | string;
    invoice_date: string;
  }>;
  refunds: Array<{
    id: string;
    currency: string;
    amount: number | string;
    status: string;
  }>;
  workflows: Array<{
    id: string;
    business_unit_id: string | null;
    name: string;
    category: string;
    last_status: string | null;
    last_execution_at: string | null;
    last_error: string | null;
  }>;
  executions: Array<{
    id: string;
    business_unit_id: string | null;
    workflow_id: string;
    status: string;
    attempt_count: number;
    error_message: string | null;
    started_at: string;
    completed_at: string | null;
  }>;
  members: Array<{ user_id: string; role: string }>;
}

export function aggregateAnalyticsSnapshot(
  raw: AnalyticsRawDataset,
  filters: AnalyticsFilters,
  now = new Date(),
) {
  const bounds = resolveDateBounds(filters, now);
  const targetBu =
    filters.scope === "business_profile" && filters.businessProfileId
      ? filters.businessProfileId
      : null;

  const matchesBu = (buId: string | null | undefined) => !targetBu || buId === targetBu;

  const prospects = raw.prospects.filter(
    (p) =>
      matchesBu(p.business_unit_id) &&
      isWithinBounds(p.created_at, bounds.startIso, bounds.endIso) &&
      (!filters.industry || (p.industry ?? "").toLowerCase() === filters.industry.toLowerCase()) &&
      (!filters.source || (p.source ?? "").toLowerCase() === filters.source.toLowerCase()) &&
      (!filters.salespersonId || p.assigned_to === filters.salespersonId) &&
      (!filters.leadStatus || p.qualification_status === filters.leadStatus),
  );

  const outreach = raw.outreachMessages.filter(
    (m) =>
      matchesBu(m.business_unit_id) &&
      m.direction === "outbound" &&
      isWithinBounds(m.created_at, bounds.startIso, bounds.endIso) &&
      (!filters.channel || m.channel === filters.channel),
  );

  const followUps = raw.followUpTasks.filter(
    (f) =>
      matchesBu(f.business_unit_id) &&
      isWithinBounds(f.created_at, bounds.startIso, bounds.endIso) &&
      (!filters.salespersonId || f.assigned_to === filters.salespersonId),
  );

  const conversations = raw.conversations.filter(
    (c) =>
      matchesBu(c.business_unit_id) &&
      isWithinBounds(c.created_at, bounds.startIso, bounds.endIso) &&
      (!filters.channel || c.channel === filters.channel) &&
      (!filters.salespersonId || c.assigned_salesperson === filters.salespersonId),
  );

  const meetings = raw.meetings.filter(
    (m) =>
      matchesBu(m.business_unit_id) &&
      isWithinBounds(m.start_at || m.created_at, bounds.startIso, bounds.endIso) &&
      (!filters.salespersonId || m.assigned_salesperson === filters.salespersonId),
  );

  const deals = raw.deals.filter(
    (d) =>
      matchesBu(d.business_unit_id) &&
      isWithinBounds(d.created_at, bounds.startIso, bounds.endIso) &&
      (!filters.salespersonId || d.assigned_to === filters.salespersonId) &&
      (!filters.source || (d.source ?? "").toLowerCase() === filters.source.toLowerCase()) &&
      (!filters.dealStatus || d.status === filters.dealStatus),
  );

  const proposals = raw.proposals.filter(
    (p) =>
      matchesBu(p.business_unit_id) &&
      isWithinBounds(p.created_at, bounds.startIso, bounds.endIso),
  );

  const invoices = raw.invoices.filter(
    (inv) =>
      matchesBu(inv.business_unit_id) &&
      isWithinBounds(`${inv.invoice_date}T12:00:00.000Z`, bounds.startIso, bounds.endIso),
  );

  const executions = raw.executions.filter(
    (ex) =>
      matchesBu(ex.business_unit_id) &&
      isWithinBounds(ex.started_at, bounds.startIso, bounds.endIso),
  );

  // Executive metrics (null when not calculable)
  const totalLeads = prospects.length;
  const newLeads = prospects.filter((p) => p.qualification_status === "new").length;
  const qualifiedLeads = prospects.filter((p) => p.qualification_status === "qualified").length;
  const unqualifiedLeads = prospects.filter((p) => p.qualification_status === "disqualified").length;
  const contactedLeads = prospects.filter((p) => p.qualification_status === "contacted").length;
  const convertedLeads = prospects.filter((p) => p.qualification_status === "converted").length;

  const activeConversations = conversations.filter((c) => c.status !== "closed").length;
  const meetingsBooked = meetings.filter((m) => m.status !== "cancelled").length;
  const meetingsCompleted = meetings.filter((m) => m.status === "completed").length;

  const wonDeals = deals.filter((d) => d.status === "won");
  const lostDeals = deals.filter((d) => d.status === "lost");
  const closedCount = wonDeals.length + lostDeals.length;

  const completedFollowUps = followUps.filter((f) => f.status === "completed").length;
  const followUpCompletionRate =
    followUps.length > 0 ? Math.round((completedFollowUps / followUps.length) * 100) : null;

  const leadToCustomerConversionRate =
    totalLeads > 0 ? Number(((convertedLeads / totalLeads) * 100).toFixed(1)) : null;

  // Average sales cycle in days (only from won deals with actual_close_date)
  const cycleDays = wonDeals
    .map((d) => {
      if (!d.actual_close_date) return null;
      const diff =
        (new Date(`${d.actual_close_date}T00:00:00Z`).getTime() -
          new Date(d.created_at).getTime()) /
        86_400_000;
      return Number.isFinite(diff) && diff >= 0 ? diff : null;
    })
    .filter((v): v is number => v !== null);

  const avgSalesCycleDays =
    cycleDays.length > 0
      ? Number((cycleDays.reduce((a, b) => a + b, 0) / cycleDays.length).toFixed(1))
      : null;

  // Currency-isolated pipeline, forecast & revenue
  const forecastByCurrency = computeForecastByCurrency(deals);
  const financeByCurrency = computeFinanceSummaryByCurrency({
    invoices,
    refunds: raw.refunds,
  });

  // Lead acquisition breakdowns
  const leadsByDayMap = new Map<string, number>();
  const leadsBySourceMap = new Map<string, number>();
  const leadsByIndustryMap = new Map<string, number>();
  const leadsByCountryMap = new Map<string, number>();
  const scoreBuckets = { "0-25": 0, "26-50": 0, "51-75": 0, "76-100": 0 };

  for (const p of prospects) {
    const day = p.created_at.slice(0, 10);
    leadsByDayMap.set(day, (leadsByDayMap.get(day) ?? 0) + 1);
    const src = p.source || "Unspecified";
    leadsBySourceMap.set(src, (leadsBySourceMap.get(src) ?? 0) + 1);
    const ind = p.industry || "Unspecified";
    leadsByIndustryMap.set(ind, (leadsByIndustryMap.get(ind) ?? 0) + 1);
    const ctry = p.country || "Unspecified";
    leadsByCountryMap.set(ctry, (leadsByCountryMap.get(ctry) ?? 0) + 1);

    if (p.lead_score <= 25) scoreBuckets["0-25"] += 1;
    else if (p.lead_score <= 50) scoreBuckets["26-50"] += 1;
    else if (p.lead_score <= 75) scoreBuckets["51-75"] += 1;
    else scoreBuckets["76-100"] += 1;
  }

  // Outreach by channel (never count drafts as sent; never invent open rates)
  const channelMap = new Map<
    string,
    {
      channel: string;
      drafted: number;
      approved: number;
      sent: number;
      delivered: number;
      replied: number;
      failed: number;
      optedOut: number;
    }
  >();

  for (const m of outreach) {
    const ch = m.channel || "other";
    const row = channelMap.get(ch) ?? {
      channel: ch,
      drafted: 0,
      approved: 0,
      sent: 0,
      delivered: 0,
      replied: 0,
      failed: 0,
      optedOut: 0,
    };
    row.drafted += 1;
    if (m.approved_at || ["approved", "scheduled", "sending", "sent", "delivered"].includes(m.status)) {
      row.approved += 1;
    }
    if (m.sent_at || ["sent", "delivered"].includes(m.status)) row.sent += 1;
    if (m.delivered_at || m.status === "delivered") row.delivered += 1;
    if (m.replied_at) row.replied += 1;
    if (m.status === "failed") row.failed += 1;
    if (m.opted_out_at) row.optedOut += 1;
    channelMap.set(ch, row);
  }

  // 4Cs Sales Funnel
  const fourCsFunnel = [
    {
      stage: "1. Connection",
      count: outreach.filter((m) => Boolean(m.sent_at || m.status === "sent" || m.status === "delivered")).length,
      description: "Prospects reached via approved outbound messages",
    },
    {
      stage: "2. Consumption",
      count: qualifiedLeads + contactedLeads + conversations.length,
      description: "Engaged / qualified prospects in review",
    },
    {
      stage: "3. Conversation",
      count: conversations.length + meetingsBooked,
      description: "Active replies, discovery conversations, and booked meetings",
    },
    {
      stage: "4. Conversion",
      count: wonDeals.length,
      description: "Closed Won deals",
    },
  ];

  // Configurable pipeline stages breakdown
  const stageCounts = raw.pipelineStages
    .filter((s) => matchesBu(s.business_unit_id))
    .map((s) => ({
      stageId: s.id,
      name: s.name,
      position: s.position,
      count: deals.filter((d) => d.pipeline_stage_id === s.id).length,
    }));

  // Automation analytics
  const succeededExecs = executions.filter((e) => e.status === "succeeded").length;
  const failedExecs = executions.filter((e) => e.status === "failed").length;
  const pendingExecs = executions.filter((e) => ["queued", "running"].includes(e.status)).length;
  const totalRetries = executions.reduce((acc, e) => acc + Math.max(0, (e.attempt_count ?? 1) - 1), 0);

  const durationsMs = executions
    .map((e) => {
      if (!e.completed_at) return null;
      const ms = new Date(e.completed_at).getTime() - new Date(e.started_at).getTime();
      return ms >= 0 ? ms : null;
    })
    .filter((v): v is number => v !== null);

  const avgDurationMs =
    durationsMs.length > 0
      ? Math.round(durationsMs.reduce((a, b) => a + b, 0) / durationsMs.length)
      : null;

  const aiDraftsTotal = outreach.filter((m) => m.generation_mode && m.generation_mode !== "manual").length;
  const aiDraftsApproved = outreach.filter(
    (m) => m.generation_mode && m.generation_mode !== "manual" && Boolean(m.approved_at),
  ).length;
  const aiDraftsRejected = outreach.filter(
    (m) => m.generation_mode && m.generation_mode !== "manual" && m.status === "rejected",
  ).length;

  // Team performance
  const teamPerformance = raw.members.map((member) => {
    const mLeads = prospects.filter((p) => p.assigned_to === member.user_id).length;
    const mFollowUps = followUps.filter(
      (f) => f.assigned_to === member.user_id && f.status === "completed",
    ).length;
    const mMeetingsBooked = meetings.filter(
      (m) => m.assigned_salesperson === member.user_id && m.status !== "cancelled",
    ).length;
    const mMeetingsCompleted = meetings.filter(
      (m) => m.assigned_salesperson === member.user_id && m.status === "completed",
    ).length;
    const mDealsWon = wonDeals.filter((d) => d.assigned_to === member.user_id);
    const mDealsLost = lostDeals.filter((d) => d.assigned_to === member.user_id).length;

    return {
      userId: member.user_id,
      role: member.role,
      leadsAssigned: mLeads,
      followUpsCompleted: mFollowUps,
      meetingsBooked: mMeetingsBooked,
      meetingsCompleted: mMeetingsCompleted,
      dealsWon: mDealsWon.length,
      dealsLost: mDealsLost,
    };
  });

  // Business profile comparison (explicit currency per profile)
  const profileComparison = raw.businessProfiles.map((bp) => {
    const bpLeads = prospects.filter((p) => p.business_unit_id === bp.id);
    const bpOutreachSent = outreach.filter(
      (m) => m.business_unit_id === bp.id && (m.sent_at || m.status === "sent" || m.status === "delivered"),
    ).length;
    const bpReplies = outreach.filter((m) => m.business_unit_id === bp.id && Boolean(m.replied_at)).length;
    const bpMeetings = meetings.filter(
      (m) => m.business_unit_id === bp.id && m.status !== "cancelled",
    ).length;
    const bpDeals = deals.filter((d) => d.business_unit_id === bp.id);
    const bpWon = bpDeals.filter((d) => d.status === "won");
    const wonMinor = bpWon.reduce(
      (acc, d) => acc + toMinorUnits(d.final_agreed_value ?? d.estimated_value ?? 0),
      0,
    );
    const openMinor = bpDeals
      .filter((d) => d.status === "open")
      .reduce((acc, d) => acc + toMinorUnits(d.estimated_value ?? 0), 0);

    return {
      id: bp.id,
      name: bp.name,
      currency: bp.currency || "USD",
      leads: bpLeads.length,
      qualifiedLeads: bpLeads.filter((l) => l.qualification_status === "qualified").length,
      outreachSent: bpOutreachSent,
      replies: bpReplies,
      meetings: bpMeetings,
      dealsWon: bpWon.length,
      wonValue: fromMinorUnits(wonMinor),
      openPipelineValue: fromMinorUnits(openMinor),
    };
  });

  return {
    bounds,
    executive: {
      totalLeads,
      newLeads,
      qualifiedLeads,
      unqualifiedLeads,
      contactedLeads,
      activeConversations,
      meetingsBooked,
      meetingsCompleted,
      dealsCreated: deals.length,
      dealsWon: wonDeals.length,
      dealsLost: lostDeals.length,
      winRatePercent: closedCount > 0 ? Math.round((wonDeals.length / closedCount) * 100) : null,
      leadToCustomerConversionRate,
      avgSalesCycleDays,
      followUpCompletionRate,
      proposalsTotal: proposals.length,
      proposalsAccepted: proposals.filter((p) => p.status === "accepted").length,
    },
    forecastByCurrency,
    financeByCurrency,
    leads: {
      overTime: Array.from(leadsByDayMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, count]) => ({ label: date, value: count })),
      bySource: Array.from(leadsBySourceMap.entries()).map(([label, value]) => ({ label, value })),
      byIndustry: Array.from(leadsByIndustryMap.entries()).map(([label, value]) => ({ label, value })),
      byCountry: Array.from(leadsByCountryMap.entries()).map(([label, value]) => ({ label, value })),
      scoreDistribution: Object.entries(scoreBuckets).map(([label, value]) => ({ label, value })),
    },
    outreachByChannel: Array.from(channelMap.values()),
    funnel: {
      fourCs: fourCsFunnel,
      pipelineStages: stageCounts,
    },
    teamPerformance,
    automation: {
      totalExecutions: executions.length,
      succeededExecutions: succeededExecs,
      failedExecutions: failedExecs,
      pendingExecutions: pendingExecs,
      totalRetries,
      avgDurationMs,
      successRatePercent:
        executions.length > 0 ? Math.round((succeededExecs / executions.length) * 100) : null,
      aiDraftsTotal,
      aiDraftsApproved,
      aiDraftsRejected,
      workflows: raw.workflows.filter((w) => !targetBu || !w.business_unit_id || w.business_unit_id === targetBu),
    },
    profileComparison,
  };
}

export async function loadAndComputeAnalytics(params: {
  supabase: SupabaseClient;
  organizationId: string;
  filters: AnalyticsFilters;
}) {
  const orgId = params.organizationId;

  const [
    buRes,
    prospectsRes,
    outreachRes,
    followUpsRes,
    convRes,
    meetingsRes,
    dealsRes,
    stagesRes,
    proposalsRes,
    invoicesRes,
    refundsRes,
    workflowsRes,
    executionsRes,
    membersRes,
  ] = await Promise.all([
    params.supabase
      .from("business_units")
      .select("id, name, currency, status")
      .eq("organization_id", orgId)
      .order("name", { ascending: true }),
    params.supabase
      .from("prospects")
      .select("id, business_unit_id, business_name, industry, country, source, qualification_status, lead_score, assigned_to, created_at")
      .eq("organization_id", orgId)
      .limit(2000),
    params.supabase
      .from("outreach_messages")
      .select("id, business_unit_id, channel, direction, status, generation_mode, approved_at, sent_at, delivered_at, replied_at, opted_out_at, created_at")
      .eq("organization_id", orgId)
      .limit(2000),
    params.supabase
      .from("follow_up_tasks")
      .select("id, business_unit_id, assigned_to, status, completed_at, created_at")
      .eq("organization_id", orgId)
      .limit(2000),
    params.supabase
      .from("conversations")
      .select("id, business_unit_id, assigned_salesperson, channel, status, intent, meeting_requested, created_at")
      .eq("organization_id", orgId)
      .limit(1000),
    params.supabase
      .from("meetings")
      .select("id, business_unit_id, assigned_salesperson, status, outcome, deal_id, start_at, created_at")
      .eq("organization_id", orgId)
      .limit(1000),
    params.supabase
      .from("deals")
      .select("id, business_unit_id, pipeline_stage_id, title, estimated_value, final_agreed_value, currency, probability, status, assigned_to, source, expected_close_date, actual_close_date, created_at")
      .eq("organization_id", orgId)
      .limit(1000),
    params.supabase
      .from("pipeline_stages")
      .select("id, business_unit_id, name, position, outcome_type")
      .eq("organization_id", orgId)
      .order("position", { ascending: true }),
    params.supabase
      .from("proposals")
      .select("id, business_unit_id, status, currency, grand_total, created_at")
      .eq("organization_id", orgId)
      .limit(1000),
    params.supabase
      .from("invoices")
      .select("id, business_unit_id, status, currency, total_amount, amount_paid, outstanding_balance, invoice_date")
      .eq("organization_id", orgId)
      .limit(1000),
    params.supabase
      .from("payment_refunds")
      .select("id, currency, amount, status")
      .eq("organization_id", orgId)
      .limit(500),
    params.supabase
      .from("automation_workflows")
      .select("id, business_unit_id, name, category, last_status, last_execution_at, last_error")
      .eq("organization_id", orgId),
    params.supabase
      .from("automation_executions")
      .select("id, business_unit_id, workflow_id, status, attempt_count, error_message, started_at, completed_at")
      .eq("organization_id", orgId)
      .limit(1000),
    params.supabase
      .from("organization_members")
      .select("user_id, role")
      .eq("organization_id", orgId)
      .eq("status", "active"),
  ]);

  return aggregateAnalyticsSnapshot(
    {
      businessProfiles: buRes.data ?? [],
      prospects: prospectsRes.data ?? [],
      outreachMessages: outreachRes.data ?? [],
      followUpTasks: followUpsRes.data ?? [],
      conversations: convRes.data ?? [],
      meetings: meetingsRes.data ?? [],
      deals: dealsRes.data ?? [],
      pipelineStages: stagesRes.data ?? [],
      proposals: proposalsRes.data ?? [],
      invoices: invoicesRes.data ?? [],
      refunds: refundsRes.data ?? [],
      workflows: workflowsRes.data ?? [],
      executions: executionsRes.data ?? [],
      members: membersRes.data ?? [],
    },
    params.filters,
  );
}

function escapeCsvCell(value: unknown): string {
  const s = String(value ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function toAnalyticsCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return lines.join("\r\n");
}
