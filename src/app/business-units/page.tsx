import { AppShell } from "@/components/layout/app-shell";
import { redirect } from "next/navigation";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { BusinessUnitsManager } from "@/features/workspaces/business-units-manager";
import type { UniversalBusinessProfile } from "@/lib/business-profiles/types";

export const dynamic = "force-dynamic";

export default async function BusinessUnitsPage() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }
  const supabase = await createSupabaseServerClient();
  const [unitsRes, activeContext] = await Promise.all([
    supabase
      .from("business_units")
      .select("*")
      .eq("organization_id", authorized.membership.organization_id)
      .in("status", ["active", "inactive", "archived"])
      .order("name", { ascending: true }),
    getActiveBusinessUnitContext().catch(() => null),
  ]);

  if (unitsRes.error) {
    return (
      <AppShell>
        <p role="alert" className="text-sm text-destructive">
          Business profiles could not be loaded.
        </p>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <BusinessUnitsManager
        units={(unitsRes.data ?? []) as unknown as UniversalBusinessProfile[]}
        activeUnitId={activeContext?.activeUnit?.id ?? null}
        canManage={["owner", "admin", "manager"].includes(authorized.membership.role)}
      />
    </AppShell>
  );
}
