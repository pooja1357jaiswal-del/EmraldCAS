"use client";

import { useState } from "react";
import { Download, Filter } from "lucide-react";
import { SimpleBarChart, SimpleLineChart } from "@/components/analytics/charts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DATE_PRESETS, type AnalyticsFilters } from "@/lib/analytics/filters";
import type { aggregateAnalyticsSnapshot } from "@/lib/analytics/engine";
import { formatCurrency } from "@/lib/deals/money";

type Snapshot = ReturnType<typeof aggregateAnalyticsSnapshot>;

const TABS = [
  { id: "executive", label: "Executive Overview" },
  { id: "leads", label: "Lead Acquisition" },
  { id: "outreach", label: "Outreach" },
  { id: "funnel", label: "4Cs & Funnel" },
  { id: "revenue", label: "Revenue" },
  { id: "forecast", label: "Forecasting (Est.)" },
  { id: "team", label: "Team" },
  { id: "automation", label: "AI & Automation" },
  { id: "comparison", label: "Profile Comparison" },
] as const;

export function AnalyticsWorkspace({
  initialSnapshot,
  initialFilters,
  businessProfiles,
  canExport,
}: {
  initialSnapshot: Snapshot;
  initialFilters: AnalyticsFilters;
  businessProfiles: Array<{ id: string; name: string }>;
  canExport: boolean;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("executive");
  const [filters, setFilters] = useState<AnalyticsFilters>(initialFilters);
  const [snapshot, setSnapshot] = useState<Snapshot>(initialSnapshot);
  const [loading, setLoading] = useState(false);

  async function applyFilters(next: AnalyticsFilters) {
    setFilters(next);
    setLoading(true);
    try {
      const qs = new URLSearchParams(next as Record<string, string>);
      const res = await fetch(`/api/analytics/overview?${qs.toString()}`);
      const json = await res.json();
      if (res.ok && json.snapshot) setSnapshot(json.snapshot);
    } finally {
      setLoading(false);
    }
  }

  function exportUrl(section: string) {
    const qs = new URLSearchParams({ ...(filters as Record<string, string>), section });
    return `/api/analytics/export?${qs.toString()}`;
  }

  const ex = snapshot.executive;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Analytics & Revenue Intelligence
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Real-time metrics calculated strictly from database records. Mixed currencies are never summed.
          </p>
        </div>
        {canExport ? (
          <div className="flex flex-wrap gap-2">
            {(["leads", "outreach", "deals", "revenue", "team", "automation"] as const).map((sec) => (
              <Button key={sec} asChild size="sm" variant="outline" className="h-8 text-xs capitalize">
                <a href={exportUrl(sec)}>
                  <Download className="mr-1 size-3" /> {sec} CSV
                </a>
              </Button>
            ))}
          </div>
        ) : null}
      </div>

      {/* Global Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card/80 p-3.5 text-xs">
        <Filter className="size-4 text-muted-foreground" />
        <select
          value={filters.preset}
          onChange={(e) => applyFilters({ ...filters, preset: e.target.value as AnalyticsFilters["preset"] })}
          className="h-8 rounded-md border bg-background px-2"
        >
          {DATE_PRESETS.map((p) => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>

        {filters.preset === "custom" ? (
          <>
            <Input
              type="date"
              value={filters.from}
              onChange={(e) => applyFilters({ ...filters, from: e.target.value })}
              className="h-8 w-36 text-xs"
            />
            <Input
              type="date"
              value={filters.to}
              onChange={(e) => applyFilters({ ...filters, to: e.target.value })}
              className="h-8 w-36 text-xs"
            />
          </>
        ) : null}

        <select
          value={filters.scope}
          onChange={(e) => applyFilters({ ...filters, scope: e.target.value as AnalyticsFilters["scope"] })}
          className="h-8 rounded-md border bg-background px-2"
        >
          <option value="organization">Organization-wide</option>
          <option value="business_profile">Single Business Profile</option>
        </select>

        {filters.scope === "business_profile" ? (
          <select
            value={filters.businessProfileId}
            onChange={(e) => applyFilters({ ...filters, businessProfileId: e.target.value })}
            className="h-8 rounded-md border bg-background px-2"
          >
            <option value="">All profiles</option>
            {businessProfiles.map((bp) => (
              <option key={bp.id} value={bp.id}>{bp.name}</option>
            ))}
          </select>
        ) : null}

        <select
          value={filters.channel}
          onChange={(e) => applyFilters({ ...filters, channel: e.target.value })}
          className="h-8 rounded-md border bg-background px-2"
        >
          <option value="">All channels</option>
          <option value="email">Email</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="linkedin">LinkedIn</option>
          <option value="instagram">Instagram</option>
          <option value="voice">Voice / Phone</option>
        </select>

        {loading ? <span className="ml-auto text-muted-foreground">Refreshing...</span> : null}
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-1 border-b">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`border-b-2 px-3 py-2 text-xs font-medium transition ${
              tab === t.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "executive" ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
          {[
            { label: "Total leads", value: ex.totalLeads },
            { label: "New / Qualified", value: `${ex.newLeads} / ${ex.qualifiedLeads}` },
            { label: "Contacted / Unqualified", value: `${ex.contactedLeads} / ${ex.unqualifiedLeads}` },
            { label: "Active conversations", value: ex.activeConversations },
            { label: "Meetings booked / done", value: `${ex.meetingsBooked} / ${ex.meetingsCompleted}` },
            { label: "Deals (Won / Lost)", value: `${ex.dealsCreated} (${ex.dealsWon}W / ${ex.dealsLost}L)` },
            { label: "Win rate", value: ex.winRatePercent != null ? `${ex.winRatePercent}%` : "Insufficient data" },
            { label: "Lead-to-customer", value: ex.leadToCustomerConversionRate != null ? `${ex.leadToCustomerConversionRate}%` : "Insufficient data" },
            { label: "Avg sales cycle", value: ex.avgSalesCycleDays != null ? `${ex.avgSalesCycleDays}d` : "Insufficient data" },
            { label: "Follow-up completion", value: ex.followUpCompletionRate != null ? `${ex.followUpCompletionRate}%` : "Insufficient data" },
            { label: "Proposals accepted", value: `${ex.proposalsAccepted}/${ex.proposalsTotal}` },
          ].map((kpi) => (
            <div key={kpi.label} className="rounded-xl border bg-card/80 p-4">
              <p className="text-[11px] text-muted-foreground">{kpi.label}</p>
              <p className="mt-1.5 text-lg font-semibold">{kpi.value}</p>
            </div>
          ))}
        </div>
      ) : null}

      {tab === "leads" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <SimpleLineChart title="Leads Generated Over Time" data={snapshot.leads.overTime} />
          <SimpleBarChart title="Leads by Source" data={snapshot.leads.bySource} />
          <SimpleBarChart title="Leads by Industry" data={snapshot.leads.byIndustry} />
          <SimpleBarChart title="Lead Score Distribution" data={snapshot.leads.scoreDistribution} />
        </div>
      ) : null}

      {tab === "outreach" ? (
        <div className="overflow-x-auto rounded-xl border bg-card/80">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Channel</th>
                <th className="px-4 py-3">Drafted</th>
                <th className="px-4 py-3">Approved</th>
                <th className="px-4 py-3">Sent</th>
                <th className="px-4 py-3">Delivered</th>
                <th className="px-4 py-3">Replied</th>
                <th className="px-4 py-3">Failed</th>
                <th className="px-4 py-3">Opted Out</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {snapshot.outreachByChannel.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">No outreach messages in selected range.</td></tr>
              ) : (
                snapshot.outreachByChannel.map((r) => (
                  <tr key={r.channel}>
                    <td className="px-4 py-3 font-medium capitalize">{r.channel}</td>
                    <td className="px-4 py-3">{r.drafted}</td>
                    <td className="px-4 py-3">{r.approved}</td>
                    <td className="px-4 py-3">{r.sent}</td>
                    <td className="px-4 py-3">{r.delivered}</td>
                    <td className="px-4 py-3">{r.replied}</td>
                    <td className="px-4 py-3">{r.failed}</td>
                    <td className="px-4 py-3">{r.optedOut}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === "funnel" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <SimpleBarChart
            title="4Cs Sales Funnel (Connection → Consumption → Conversation → Conversion)"
            data={snapshot.funnel.fourCs.map((f) => ({ label: f.stage, value: f.count }))}
          />
          <SimpleBarChart
            title="Configurable Pipeline Stages"
            data={snapshot.funnel.pipelineStages.map((s) => ({ label: s.name, value: s.count }))}
          />
        </div>
      ) : null}

      {tab === "revenue" ? (
        <div className="grid gap-4 md:grid-cols-2">
          {snapshot.financeByCurrency.length === 0 ? (
            <div className="rounded-xl border border-dashed p-8 text-xs text-muted-foreground">
              No issued invoices or payments in this range. Won deal values are shown separately in Forecasting.
            </div>
          ) : (
            snapshot.financeByCurrency.map((f) => (
              <div key={f.currency} className="rounded-xl border bg-card/80 p-5 space-y-2 text-xs">
                <p className="font-semibold uppercase tracking-wide text-muted-foreground">{f.currency} Revenue</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div><p className="text-muted-foreground">Invoiced</p><p className="font-semibold">{formatCurrency(f.totalInvoiced, f.currency)}</p></div>
                  <div><p className="text-muted-foreground">Cash Collected</p><p className="font-semibold">{formatCurrency(f.totalCollected, f.currency)}</p></div>
                  <div><p className="text-muted-foreground">Outstanding</p><p className="font-semibold">{formatCurrency(f.outstandingReceivables, f.currency)}</p></div>
                  <div><p className="text-muted-foreground">Refunded</p><p className="font-semibold">{formatCurrency(f.refundedTotal, f.currency)}</p></div>
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}

      {tab === "forecast" ? (
        <div className="space-y-3">
          <p className="text-xs text-amber-400">
            All forecast figures are weighted estimates derived from deal probabilities and historical win rates — not guaranteed revenue.
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            {snapshot.forecastByCurrency.map((d) => (
              <div key={d.currency} className="rounded-xl border bg-card/80 p-5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{d.currency} Forecast</span>
                  <Badge variant="outline">Win rate: {d.winRatePercent}%</Badge>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div><p className="text-muted-foreground">Open pipeline</p><p className="font-semibold">{formatCurrency(d.totalPipelineValue, d.currency)}</p></div>
                  <div><p className="text-muted-foreground">Weighted est.</p><p className="font-semibold">{formatCurrency(d.weightedPipelineValue, d.currency)}</p></div>
                  <div><p className="text-muted-foreground">Won value</p><p className="font-semibold">{formatCurrency(d.wonValue, d.currency)}</p></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {tab === "team" ? (
        <div className="overflow-x-auto rounded-xl border bg-card/80">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Leads</th>
                <th className="px-4 py-3">Follow-ups Done</th>
                <th className="px-4 py-3">Meetings (Booked/Done)</th>
                <th className="px-4 py-3">Deals (Won/Lost)</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {snapshot.teamPerformance.map((m) => (
                <tr key={m.userId}>
                  <td className="px-4 py-3 font-mono">{m.userId.slice(0, 10)}</td>
                  <td className="px-4 py-3 capitalize">{m.role}</td>
                  <td className="px-4 py-3">{m.leadsAssigned}</td>
                  <td className="px-4 py-3">{m.followUpsCompleted}</td>
                  <td className="px-4 py-3">{m.meetingsBooked} / {m.meetingsCompleted}</td>
                  <td className="px-4 py-3">{m.dealsWon} / {m.dealsLost}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === "automation" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Workflow executions", value: snapshot.automation.totalExecutions },
            { label: "Succeeded / Failed", value: `${snapshot.automation.succeededExecutions} / ${snapshot.automation.failedExecutions}` },
            { label: "Success rate", value: snapshot.automation.successRatePercent != null ? `${snapshot.automation.successRatePercent}%` : "No executions" },
            { label: "AI Drafts (Approved/Rejected)", value: `${snapshot.automation.aiDraftsTotal} (${snapshot.automation.aiDraftsApproved}/${snapshot.automation.aiDraftsRejected})` },
          ].map((c) => (
            <div key={c.label} className="rounded-xl border bg-card/80 p-4 text-xs">
              <p className="text-muted-foreground">{c.label}</p>
              <p className="mt-1.5 text-lg font-semibold">{c.value}</p>
            </div>
          ))}
        </div>
      ) : null}

      {tab === "comparison" ? (
        <div className="overflow-x-auto rounded-xl border bg-card/80">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Business Profile</th>
                <th className="px-4 py-3">Currency</th>
                <th className="px-4 py-3">Leads (Qual)</th>
                <th className="px-4 py-3">Sent / Replies</th>
                <th className="px-4 py-3">Meetings</th>
                <th className="px-4 py-3">Deals Won</th>
                <th className="px-4 py-3">Won Value</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {snapshot.profileComparison.map((bp) => (
                <tr key={bp.id}>
                  <td className="px-4 py-3 font-medium">{bp.name}</td>
                  <td className="px-4 py-3">{bp.currency}</td>
                  <td className="px-4 py-3">{bp.leads} ({bp.qualifiedLeads})</td>
                  <td className="px-4 py-3">{bp.outreachSent} / {bp.replies}</td>
                  <td className="px-4 py-3">{bp.meetings}</td>
                  <td className="px-4 py-3">{bp.dealsWon}</td>
                  <td className="px-4 py-3">{formatCurrency(bp.wonValue, bp.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
