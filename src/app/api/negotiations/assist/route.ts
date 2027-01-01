import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { generateNegotiationStrategy } from "@/lib/deals/ai-service";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const bodySchema = z.object({
  dealTitle: z.string().trim().min(1),
  topic: z.string().trim().min(1),
  prospectObjection: z.string().trim().min(1).max(2000),
});

export async function POST(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager", "sales", "researcher"]);
  } catch {
    return NextResponse.json({ error: "Permission required." }, { status: 403 });
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return NextResponse.json({ error: "Active business unit required." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const result = await generateNegotiationStrategy({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
    topic: parsed.data.topic,
    prospectObjection: parsed.data.prospectObjection,
    dealTitle: parsed.data.dealTitle,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.statusCode });
  }

  return NextResponse.json({ ok: true, model: result.model, strategy: result.data });
}
