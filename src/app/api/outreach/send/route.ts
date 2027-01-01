import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { dispatchApprovedOutreachMessage } from "@/lib/outreach/outreach-service";
import { sendMessageRequestSchema } from "@/lib/outreach/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationRole([
      "owner",
      "admin",
      "manager",
      "sales",
    ]);
  } catch {
    return NextResponse.json(
      { error: "Authentication or send permission required." },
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
  const parsed = sendMessageRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid send payload." },
      { status: 400 },
    );
  }

  const manualConfirmation = body?.manualConfirmation === true;
  const supabase = await createSupabaseServerClient();

  const result = await dispatchApprovedOutreachMessage({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
    actorId: authorized.user.id,
    actorRole: authorized.membership.role,
    messageId: parsed.data.messageId,
    scheduledAt: parsed.data.scheduledAt || undefined,
    manualConfirmation,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, reasons: result.reasons ?? [] },
      { status: result.statusCode },
    );
  }

  return NextResponse.json(result);
}
