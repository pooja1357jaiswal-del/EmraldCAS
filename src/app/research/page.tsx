import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ResearchWorkspace } from "@/features/research/research-workspace";

export const dynamic = "force-dynamic";

export default async function ResearchPage() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) redirect("/business-units");

  const supabase = await createSupabaseServerClient();
  const { data: prospects, error } = await supabase
    .from("prospects")
    .select("id,business_name,industry,website,verification_status,lead_score,qualification_status")
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <AppShell>
      <ResearchWorkspace
        prospects={(prospects ?? []).map((prospect) => ({
          id: prospect.id,
          businessName: prospect.business_name,
          industry: prospect.industry,
          website: prospect.website,
          verificationStatus: prospect.verification_status,
          leadScore: prospect.lead_score,
          qualificationStatus: prospect.qualification_status,
        }))}
        loadError={Boolean(error)}
        aiConfigured={Boolean(
          process.env.AI_PROVIDER_API_KEY?.trim() &&
          process.env.AI_PROVIDER_BASE_URL?.trim() &&
          process.env.AI_PROVIDER_MODEL?.trim(),
        )}
      />
    </AppShell>
  );
}
