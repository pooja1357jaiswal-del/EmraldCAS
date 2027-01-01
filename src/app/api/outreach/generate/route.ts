import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { generatePersonalizedOutreachMessage } from "@/lib/outreach/message-generator";
import { saveOutreachDraft } from "@/lib/outreach/outreach-service";
import { generateMessageRequestSchema } from "@/lib/outreach/schemas";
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
      { error: "Authentication or organization permission required." },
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
  const parsed = generateMessageRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid generation request." },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const generated = await generatePersonalizedOutreachMessage({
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
    contactId: parsed.data.contactId || undefined,
    templateId: parsed.data.templateId || undefined,
    channel: parsed.data.channel,
    tone: parsed.data.tone,
    customCta: parsed.data.customCta || undefined,
    customInstructions: parsed.data.customInstructions || undefined,
    linkedinSubtype: parsed.data.linkedinSubtype,
    mode: parsed.data.mode,
    existingSubject: parsed.data.existingSubject,
    existingBody: parsed.data.existingBody,
  });

  if (!generated.ok) {
    return NextResponse.json(
      { error: generated.error },
      { status: generated.statusCode },
    );
  }

  const saved = await saveOutreachDraft({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
    userId: authorized.user.id,
    prospectId: parsed.data.prospectId,
    contactId: parsed.data.contactId || null,
    campaignId: parsed.data.campaignId || null,
    templateId: parsed.data.templateId || null,
    parentMessageId: parsed.data.parentMessageId || null,
    channel: parsed.data.channel,
    subject: generated.draft.subject,
    body: generated.draft.body,
    tone: parsed.data.tone,
    cta: generated.draft.cta ?? (parsed.data.customCta || null),
    variantLabel: parsed.data.mode === "alternative_version" ? "alt" : "v1",
    voiceScript: generated.draft.voiceScript,
    personalizationContext: {
      ...generated.personalizationContext,
      provider: generated.provider,
      model: generated.model,
    },
  });

  if (!saved.ok) {
    return NextResponse.json(
      { error: saved.error },
      { status: saved.statusCode },
    );
  }

  return NextResponse.json({
    messageId: saved.messageId,
    status: "draft",
    draft: generated.draft,
    provider: generated.provider,
    model: generated.model,
    usage: generated.usage,
  });
}
