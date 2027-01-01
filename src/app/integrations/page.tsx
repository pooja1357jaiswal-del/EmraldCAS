import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { IntegrationHub } from "@/features/integrations/integration-hub";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { listUnifiedProviderAdapters } from "@/lib/integrations/registry";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function IntegrationsPage() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const [connRes, webhookRes, healthRes, profilesRes] = await Promise.all([
    supabase
      .from("integration_connections")
      .select("id, business_unit_id, provider_key, status, last_verified_at, last_error")
      .eq("organization_id", orgId),
    supabase
      .from("integration_webhook_events")
      .select("id, provider_key, provider_event_id, event_type, signature_verified, replay_checked, status, retry_count, error_message, received_at")
      .eq("organization_id", orgId)
      .order("received_at", { ascending: false })
      .limit(50),
    supabase
      .from("integration_health_logs")
      .select("id, provider_key, operation, status, duration_ms, error_message, created_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("business_units")
      .select("id, name")
      .eq("organization_id", orgId)
      .eq("status", "active")
      .order("name", { ascending: true }),
  ]);

  return (
    <AppShell>
      <IntegrationHub
        adapters={listUnifiedProviderAdapters()}
        connections={connRes.data ?? []}
        webhookEvents={webhookRes.data ?? []}
        healthLogs={healthRes.data ?? []}
        businessProfiles={profilesRes.data ?? []}
        canManage={["owner", "admin", "manager"].includes(authorized.membership.role)}
      />
    </AppShell>
  );
}
