import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getBusinessContextForAi } from "@/lib/business-profiles/context-engine";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const requestedProfileId = request.nextUrl.searchParams.get("businessProfileId")?.trim();
  const prospectId = request.nextUrl.searchParams.get("prospectId")?.trim() || null;

  let profileId = requestedProfileId;
  if (!profileId) {
    const active = await getActiveBusinessUnitContext();
    profileId = active.activeUnit?.id;
  }

  if (!profileId) {
    return NextResponse.json(
      { error: "No active business profile selected." },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const result = await getBusinessContextForAi({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessProfileId: profileId,
    prospectId,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.statusCode });
  }
  return NextResponse.json({ ok: true, context: result.context });
}
