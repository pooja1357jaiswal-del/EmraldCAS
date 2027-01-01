import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { ProspectForm } from "@/features/crm/prospect-form";

export const dynamic = "force-dynamic";

export default async function NewProspectPage() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) redirect("/business-units");

  return (
    <AppShell>
      <ProspectForm
        title="Add prospect"
        organizationId={authorized.membership.organization_id}
        businessUnitId={context.activeUnit.id}
      />
    </AppShell>
  );
}
