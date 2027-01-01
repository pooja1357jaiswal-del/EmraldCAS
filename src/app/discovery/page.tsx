import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { DiscoveryWorkspace } from "@/features/discovery/discovery-workspace";

export const dynamic = "force-dynamic";

export default async function DiscoveryPage() {
  try {
    await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) redirect("/business-units");

  return (
    <AppShell>
      <DiscoveryWorkspace
        keyConfigured={Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim())}
      />
    </AppShell>
  );
}
