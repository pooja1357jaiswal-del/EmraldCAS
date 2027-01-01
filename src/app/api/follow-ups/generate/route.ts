import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { generateAiFollowUpDraft } from "@/lib/follow-ups/ai-generator";
import { generateFollowUpDraftSchema } from "@/lib/follow-ups/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationRole([
      "owner",
      "admin",
      "manager",
      "sales",
      "researcher",
    ]);
  } catch {
    return NextResponse.json(
      { error: "Authentication or permission required." },
      { status: 403 },
    );
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return NextResponse.json(
      { error: "Active business unit required." },
      { status: 400 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = generateFollowUpDraftSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid generation payload." },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const result = await generateAiFollowUpDraft({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessUnit: {
      id: context.activeUnit.id,
      name: context.activeUnit.name,
      slug: context.activeUnit.slug,
      industry: context.activeUnit.industry,
      description: context.activeUnit.description,
    },
    userId: authorized.user.id,
    prospectId: parsed.data.prospectId,
    contactId: parsed.data.contactId || null,
    channel: parsed.data.channel,
    approach: parsed.data.approach,
    objective: parsed.data.objective || undefined,
    tone: parsed.data.tone,
    mode: parsed.data.mode,
    existingSubject: parsed.data.existingSubject,
    existingDraft: parsed.data.existingDraft,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.statusCode },
    );
  }

  return NextResponse.json(result);
}
