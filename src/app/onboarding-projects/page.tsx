import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { OnboardingWorkspace } from "@/features/finance/onboarding-workspace";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function OnboardingProjectsPage() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) redirect("/business-units");

  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;
  const supabase = await createSupabaseServerClient();

  const [projectsRes, tasksRes] = await Promise.all([
    supabase
      .from("onboarding_projects")
      .select("id, name, client_id, current_stage, target_completion_date")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false }),
    supabase
      .from("onboarding_tasks")
      .select("id, project_id, title, priority, status")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("sort_order", { ascending: true }),
  ]);

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Client Onboarding</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track post-sale onboarding stages and business-unit checklists for {context.activeUnit.name}.
          </p>
        </div>
        <OnboardingWorkspace
          projects={projectsRes.data ?? []}
          tasks={tasksRes.data ?? []}
        />
      </div>
    </AppShell>
  );
}
