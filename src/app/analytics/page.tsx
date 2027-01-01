import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { AnalyticsWorkspace } from "@/features/analytics/analytics-workspace";
import { loadAndComputeAnalytics } from "@/lib/analytics/engine";
import { analyticsFilterSchema } from "@/lib/analytics/filters";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }

  const initialFilters = analyticsFilterSchema.parse({});
  const supabase = await createSupabaseServerClient();

  const [snapshot, profilesRes] = await Promise.all([
    loadAndComputeAnalytics({
      supabase,
      organizationId: authorized.membership.organization_id,
      filters: initialFilters,
    }),
    supabase
      .from("business_units")
      .select("id, name")
      .eq("organization_id", authorized.membership.organization_id)
      .order("name", { ascending: true }),
  ]);

  return (
    <AppShell>
      <AnalyticsWorkspace
        initialSnapshot={snapshot}
        initialFilters={initialFilters}
        businessProfiles={profilesRes.data ?? []}
        canExport={["owner", "admin", "manager", "sales", "researcher"].includes(
          authorized.membership.role,
        )}
      />
    </AppShell>
  );
}
