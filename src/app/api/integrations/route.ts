import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireOrganizationMembership, requireOrganizationRole } from "@/lib/auth/authorization";
import { listUnifiedProviderAdapters } from "@/lib/integrations/registry";
import { checkN8nHealth } from "@/lib/n8n/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getOutreachProvider } from "@/lib/outreach/providers/registry";

const actionSchema = z.object({
  action: z.enum(["test_connection", "disconnect"]),
  providerKey: z.string().trim().min(2),
  businessUnitId: z.string().uuid().nullable().optional(),
});

export async function GET() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const [connRes, webhookRes, healthRes] = await Promise.all([
    supabase
      .from("integration_connections")
      .select(
        "id, business_unit_id, provider_key, category, display_name, auth_type, status, scopes, token_expires_at, last_verified_at, last_sync_at, last_error",
      )
      .eq("organization_id", orgId),
    supabase
      .from("integration_webhook_events")
      .select(
        "id, provider_key, provider_event_id, event_type, signature_verified, replay_checked, status, retry_count, error_message, received_at",
      )
      .eq("organization_id", orgId)
      .order("received_at", { ascending: false })
      .limit(50),
    supabase
      .from("integration_health_logs")
      .select("id, provider_key, operation, status, duration_ms, error_message, created_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  return NextResponse.json({
    adapters: listUnifiedProviderAdapters(),
    connections: connRes.data ?? [],
    webhookEvents: webhookRes.data ?? [],
    healthLogs: healthRes.data ?? [],
  });
}

export async function POST(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  } catch {
    return NextResponse.json({ error: "Manager, admin, or owner permission required." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid integration request." }, { status: 400 });
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();
  const adapters = listUnifiedProviderAdapters();
  const adapter = adapters.find((a) => a.providerKey === parsed.data.providerKey);
  if (!adapter) {
    return NextResponse.json({ error: "Unknown integration provider." }, { status: 404 });
  }

  const startedMs = Date.now();

  if (parsed.data.action === "disconnect") {
    await supabase
      .from("integration_connections")
      .update({
        status: "disconnected",
        encrypted_credentials: null,
        last_error: null,
      })
      .eq("organization_id", orgId)
      .eq("provider_key", adapter.providerKey);

    return NextResponse.json({ ok: true, status: "disconnected" });
  }

  // test_connection: never claim connected unless actual server-side verification succeeds
  let ok = false;
  let errorMsg: string | null = null;

  if (adapter.providerKey === "crm_csv_xlsx") {
    ok = true;
  } else if (adapter.providerKey === "n8n") {
    const h = await checkN8nHealth();
    ok = h.status === "connected";
    if (!ok) errorMsg = h.error ?? `n8n status: ${h.status}`;
  } else if (
    adapter.providerKey === "email" ||
    adapter.providerKey === "whatsapp" ||
    adapter.providerKey === "instagram" ||
    adapter.providerKey === "linkedin" ||
    adapter.providerKey === "voice"
  ) {
    if (!adapter.configured) {
      ok = false;
      errorMsg = `Missing server configuration: ${adapter.requiredScopesOrEnv.join(", ")}`;
    } else {
      const provider = getOutreachProvider(adapter.providerKey);
      const verification = await provider.verifyConnection();
      ok = verification.ok;
      if (!ok) errorMsg = verification.detail;
    }
  } else if (
    adapter.category === "calendar" ||
    adapter.category === "payments" ||
    adapter.category === "crm_data"
  ) {
    ok = false;
    errorMsg =
      "This provider requires a completed OAuth/API verification flow. No live connection was verified.";
  } else if (!adapter.configured) {
    ok = false;
    errorMsg = `Missing server configuration: ${adapter.requiredScopesOrEnv.join(", ")}`;
  } else {
    ok = true;
  }

  const durationMs = Date.now() - startedMs;

  await supabase.from("integration_connections").upsert(
    {
      organization_id: orgId,
      business_unit_id: parsed.data.businessUnitId ?? null,
      provider_key: adapter.providerKey,
      category: adapter.category,
      display_name: adapter.displayName,
      auth_type: adapter.authType,
      status: ok ? "connected" : "disconnected",
      last_verified_at: ok ? new Date().toISOString() : null,
      last_error: errorMsg,
      connected_by: authorized.user.id,
    },
    { onConflict: "organization_id,business_unit_id,provider_key" },
  );

  await supabase.from("integration_health_logs").insert({
    organization_id: orgId,
    business_unit_id: parsed.data.businessUnitId ?? null,
    provider_key: adapter.providerKey,
    operation: "test_connection",
    status: ok ? "succeeded" : "failed",
    duration_ms: durationMs,
    error_message: errorMsg,
  });

  return NextResponse.json(
    {
      ok,
      status: ok ? "connected" : "disconnected",
      error: errorMsg,
    },
    { status: ok ? 200 : 422 },
  );
}
