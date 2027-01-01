import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const reviewSchema = z.object({
  status: z.enum(["approved", "rejected"]),
});

export async function PATCH(
  request: NextRequest,
  contextRoute: { params: Promise<{ id: string }> },
) {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  } catch {
    return NextResponse.json({ error: "Permission required." }, { status: 403 });
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return NextResponse.json({ error: "Active business unit required." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid review status." }, { status: 400 });
  }

  const { id } = await contextRoute.params;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("prospect_service_recommendations")
    .update({
      status: parsed.data.status,
      reviewed_by: authorized.user.id,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id);

  if (error) {
    return NextResponse.json({ error: "Recommendation review could not be saved." }, { status: 500 });
  }
  return NextResponse.json({ status: parsed.data.status });
}
