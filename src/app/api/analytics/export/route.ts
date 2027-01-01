import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { loadAndComputeAnalytics, toAnalyticsCsv } from "@/lib/analytics/engine";
import { analyticsFilterSchema } from "@/lib/analytics/filters";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager", "sales", "researcher"]);
  } catch {
    return NextResponse.json({ error: "Permission required for analytics export." }, { status: 403 });
  }

  const section = request.nextUrl.searchParams.get("section") || "leads";
  const sp = Object.fromEntries(request.nextUrl.searchParams.entries());
  const parsed = analyticsFilterSchema.safeParse(sp);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid filters." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const snapshot = await loadAndComputeAnalytics({
    supabase,
    organizationId: authorized.membership.organization_id,
    filters: parsed.data,
  });

  let csv = "";
  if (section === "outreach") {
    csv = toAnalyticsCsv(
      ["Channel", "Drafted", "Approved", "Sent", "Delivered", "Replied", "Failed", "Opted Out"],
      snapshot.outreachByChannel.map((r) => [
        r.channel, r.drafted, r.approved, r.sent, r.delivered, r.replied, r.failed, r.optedOut,
      ]),
    );
  } else if (section === "revenue") {
    csv = toAnalyticsCsv(
      ["Currency", "Total Invoiced", "Cash Collected", "Outstanding", "Overdue", "Refunded"],
      snapshot.financeByCurrency.map((f) => [
        f.currency, f.totalInvoiced, f.totalCollected, f.outstandingReceivables, f.overdueAmount, f.refundedTotal,
      ]),
    );
  } else if (section === "deals") {
    csv = toAnalyticsCsv(
      ["Currency", "Open Deals", "Won Deals", "Lost Deals", "Open Pipeline", "Weighted Pipeline", "Won Value", "Win Rate %"],
      snapshot.forecastByCurrency.map((d) => [
        d.currency, d.openCount, d.wonCount, d.lostCount, d.totalPipelineValue, d.weightedPipelineValue, d.wonValue, d.winRatePercent,
      ]),
    );
  } else if (section === "team") {
    csv = toAnalyticsCsv(
      ["User ID", "Role", "Leads Assigned", "Follow-ups Completed", "Meetings Booked", "Meetings Completed", "Deals Won", "Deals Lost"],
      snapshot.teamPerformance.map((t) => [
        t.userId, t.role, t.leadsAssigned, t.followUpsCompleted, t.meetingsBooked, t.meetingsCompleted, t.dealsWon, t.dealsLost,
      ]),
    );
  } else if (section === "automation") {
    csv = toAnalyticsCsv(
      ["Workflow", "Category", "Last Status", "Last Execution", "Last Error"],
      snapshot.automation.workflows.map((w) => [
        w.name, w.category, w.last_status ?? "never", w.last_execution_at ?? "", w.last_error ?? "",
      ]),
    );
  } else {
    csv = toAnalyticsCsv(
      ["Source", "Lead Count"],
      snapshot.leads.bySource.map((s) => [s.label, s.value]),
    );
  }

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="emrald-cas-${section}-analytics.csv"`,
    },
  });
}
