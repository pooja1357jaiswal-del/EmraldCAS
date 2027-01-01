import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { executeAllowlistedAiAction } from "@/lib/ai/action-registry";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const recommendationDecisionSchema = z.object({
  recommendationId: z.string().uuid(),
  decision: z.enum(["accepted", "dismissed"]),
});

export async function POST(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager", "sales", "researcher"]);
  } catch {
    return NextResponse.json({ error: "Permission required." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const supabase = await createSupabaseServerClient();

  if (body && typeof body === "object" && "recommendationId" in body) {
    const parsed = recommendationDecisionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid recommendation update." }, { status: 400 });
    }
    const { error } = await supabase
      .from("ai_recommendations")
      .update({
        status: parsed.data.decision,
        decided_by: authorized.user.id,
        decided_at: new Date().toISOString(),
      })
      .eq("id", parsed.data.recommendationId)
      .eq("organization_id", authorized.membership.organization_id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, status: parsed.data.decision });
  }

  const res = await executeAllowlistedAiAction({
    supabase,
    organizationId: authorized.membership.organization_id,
    userId: authorized.user.id,
    rawInput: body,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.statusCode });
  }
  return NextResponse.json(res);
}
