import { AppShell } from "@/components/layout/app-shell";
import { DashboardOverview } from "@/features/dashboard/dashboard-overview";

export const dynamic = "force-static";

export default function Home() {
  return (
    <AppShell>
      <DashboardOverview
        userEmail={undefined}
        memberships={[]}
        members={[]}
        businessUnits={[]}
        activities={[]}
      />
    </AppShell>
  );
}
