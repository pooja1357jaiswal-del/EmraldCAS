import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { loadAndComputeAnalytics } from "@/lib/analytics/engine";
import { analyticsFilterSchema } from "@/lib/analytics/filters";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const sp = Object.fromEntries(request.nextUrl.searchParams.entries());
  const parsed = analyticsFilterSchema.safeParse(sp);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid analytics filters." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const snapshot = await loadAndComputeAnalytics({
    supabase,
    organizationId: authorized.membership.organization_id,
    filters: parsed.data,
  });

  return NextResponse.json({ ok: true, snapshot });
}
