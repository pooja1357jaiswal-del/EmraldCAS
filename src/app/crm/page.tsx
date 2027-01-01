import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function CrmOverviewPage() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return (
      <AppShell>
        <h1 className="text-2xl font-semibold">CRM Overview</h1>
        <div className="mt-6 flex min-h-56 items-center justify-center rounded-lg border text-sm text-muted-foreground">
          Select or create an active business unit to view CRM data.
        </div>
      </AppShell>
    );
  }

  const supabase = await createSupabaseServerClient();
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString();

  const [
    total,
    newProspects,
    qualified,
    contacted,
    followUpsDue,
    unassigned,
  ] = await Promise.all([
    supabase.from("prospects").select("id", { count: "exact", head: true }).eq("organization_id", authorized.membership.organization_id).eq("business_unit_id", context.activeUnit.id).is("archived_at", null),
    supabase.from("prospects").select("id", { count: "exact", head: true }).eq("organization_id", authorized.membership.organization_id).eq("business_unit_id", context.activeUnit.id).is("archived_at", null).eq("qualification_status", "new"),
    supabase.from("prospects").select("id", { count: "exact", head: true }).eq("organization_id", authorized.membership.organization_id).eq("business_unit_id", context.activeUnit.id).is("archived_at", null).eq("qualification_status", "qualified"),
    supabase.from("prospects").select("id", { count: "exact", head: true }).eq("organization_id", authorized.membership.organization_id).eq("business_unit_id", context.activeUnit.id).is("archived_at", null).eq("qualification_status", "contacted"),
    supabase.from("prospects").select("id", { count: "exact", head: true }).eq("organization_id", authorized.membership.organization_id).eq("business_unit_id", context.activeUnit.id).is("archived_at", null).lt("next_follow_up_at", todayEnd).gte("next_follow_up_at", todayStart),
    supabase.from("prospects").select("id", { count: "exact", head: true }).eq("organization_id", authorized.membership.organization_id).eq("business_unit_id", context.activeUnit.id).is("archived_at", null).is("assigned_to", null),
  ]);

  const metric = (result: { count: number | null; error: unknown }) =>
    result.error ? "Unavailable" : String(result.count ?? 0);

  const metrics = [
    ["Total prospects", metric(total)],
    ["New prospects", metric(newProspects)],
    ["Qualified prospects", metric(qualified)],
    ["Contacted prospects", metric(contacted)],
    ["Interested prospects", "Not tracked"],
    ["Follow-ups due today", metric(followUpsDue)],
    ["Unassigned prospects", metric(unassigned)],
  ];

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-semibold">CRM Overview</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Accurate prospect counts for {context.activeUnit.name}.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map(([label, value]) => (
            <div key={label} className="rounded-lg border bg-card p-5">
              <p className="text-sm text-muted-foreground">{label}</p>
              <p className="mt-2 text-2xl font-semibold">{value}</p>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
