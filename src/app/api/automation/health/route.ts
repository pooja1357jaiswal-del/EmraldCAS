import { NextResponse } from "next/server";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { checkN8nHealth, getN8nConfigStatus } from "@/lib/n8n/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: cfg } = await supabase
    .from("n8n_integrations")
    .select("base_url, enabled, last_health_check_at, last_health_status, last_health_error")
    .eq("organization_id", authorized.membership.organization_id)
    .maybeSingle();

  const status = getN8nConfigStatus(cfg?.base_url);
  return NextResponse.json({ config: status, integration: cfg ?? null });
}

export async function POST() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: cfg } = await supabase
    .from("n8n_integrations")
    .select("base_url")
    .eq("organization_id", authorized.membership.organization_id)
    .maybeSingle();

  const health = await checkN8nHealth(cfg?.base_url);
  return NextResponse.json({ ok: health.status === "connected", health });
}
