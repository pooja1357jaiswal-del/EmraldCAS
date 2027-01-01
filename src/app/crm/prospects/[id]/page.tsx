import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ProspectDetail } from "@/features/crm/prospect-detail";

export const dynamic = "force-dynamic";

export default async function ProspectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }
  const { id } = await params;
  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) redirect("/business-units");

  const supabase = await createSupabaseServerClient();
  const { data: prospect, error } = await supabase
    .from("prospects")
    .select("*")
    .eq("id", id)
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .is("archived_at", null)
    .maybeSingle();

  if (error || !prospect) redirect("/crm/prospects");

  const [contactsResult, activitiesResult, membersResult, researchResult] =
    await Promise.all([
      supabase
        .from("contacts")
        .select("id, full_name, designation, email, phone, linkedin_url, is_primary")
        .eq("prospect_id", id)
        .eq("organization_id", authorized.membership.organization_id)
        .eq("business_unit_id", context.activeUnit.id)
        .order("is_primary", { ascending: false }),
      supabase
        .from("activities")
        .select("id, activity_type, title, description, outcome, occurred_at, performed_by")
        .eq("prospect_id", id)
        .eq("organization_id", authorized.membership.organization_id)
        .eq("business_unit_id", context.activeUnit.id)
        .order("occurred_at", { ascending: false })
        .limit(50),
      supabase
        .from("organization_members")
        .select("user_id, role")
        .eq("organization_id", authorized.membership.organization_id)
        .eq("status", "active"),
      supabase
        .from("prospect_research_reports")
        .select("id, executive_summary, sales_angle, research_confidence, research_timestamp")
        .eq("prospect_id", id)
        .eq("organization_id", authorized.membership.organization_id)
        .eq("business_unit_id", context.activeUnit.id)
        .order("research_timestamp", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

  return (
    <AppShell>
      <ProspectDetail
        prospect={prospect}
        contacts={contactsResult.data ?? []}
        activities={activitiesResult.data ?? []}
        members={membersResult.data ?? []}
        latestResearch={researchResult.data ?? null}
        canManage={["owner", "admin", "manager", "sales", "researcher"].includes(
          authorized.membership.role,
        )}
      />
    </AppShell>
  );
}
