import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { executeProspectResearch } from "@/lib/research/research-service";

export async function POST(
  request: NextRequest,
  contextRoute: { params: Promise<{ id: string }> },
) {
  let authorized;
  try {
    authorized = await requireOrganizationRole([
      "owner",
      "admin",
      "manager",
      "sales",
      "researcher",
    ]);
  } catch {
    return NextResponse.json(
      { error: "Authentication or organization permission required." },
      { status: 401 },
    );
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return NextResponse.json({ error: "Active business unit required." }, { status: 400 });
  }

  const { id: prospectId } = await contextRoute.params;
  const body = await request.json().catch(() => ({ refresh: false }));
  const refresh = body?.refresh === true;
  const supabase = await createSupabaseServerClient();

  const { data: prospect } = await supabase
    .from("prospects")
    .select("id")
    .eq("id", prospectId)
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .is("archived_at", null)
    .maybeSingle();

  if (!prospect) {
    return NextResponse.json({ error: "Prospect not found." }, { status: 404 });
  }

  if (!refresh) {
    const { data: activeJob } = await supabase
      .from("prospect_research_jobs")
      .select("id,status,progress,error_message")
      .eq("prospect_id", prospectId)
      .eq("organization_id", authorized.membership.organization_id)
      .eq("business_unit_id", context.activeUnit.id)
      .in("status", ["pending", "running"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (activeJob) {
      return NextResponse.json({ job: activeJob });
    }
  }

  const { data: job, error: jobError } = await supabase
    .from("prospect_research_jobs")
    .insert({
      organization_id: authorized.membership.organization_id,
      business_unit_id: context.activeUnit.id,
      prospect_id: prospectId,
      created_by: authorized.user.id,
      status: "pending",
      progress: 0,
    })
    .select("id,status,progress")
    .single();

  if (jobError || !job) {
    return NextResponse.json(
      { error: "Research job could not be queued. Verify database migrations." },
      { status: 500 },
    );
  }

  const execution = await executeProspectResearch({
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
    prospectId,
    userId: authorized.user.id,
    jobId: job.id,
  });

  const { data: updatedJob } = await supabase
    .from("prospect_research_jobs")
    .select("id,status,progress,error_message,completed_at")
    .eq("id", job.id)
    .single();

  if (!execution.ok) {
    return NextResponse.json(
      { error: execution.error, job: updatedJob },
      { status: 502 },
    );
  }

  return NextResponse.json({
    job: updatedJob,
    reportId: execution.reportId,
    score: execution.score,
  });
}

export async function GET(
  _request: NextRequest,
  contextRoute: { params: Promise<{ id: string }> },
) {
  let authorized;
  try {
    authorized = await requireOrganizationRole([
      "owner",
      "admin",
      "manager",
      "sales",
      "researcher",
      "viewer",
    ]);
  } catch {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return NextResponse.json({ error: "Active business unit required." }, { status: 400 });
  }

  const { id: prospectId } = await contextRoute.params;
  const supabase = await createSupabaseServerClient();
  const { data: job, error } = await supabase
    .from("prospect_research_jobs")
    .select("id,status,progress,error_message,provider,model,retry_count,completed_at,created_at")
    .eq("prospect_id", prospectId)
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "Research status could not be loaded." }, { status: 500 });
  }
  return NextResponse.json({ job });
}
