import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { generatePersonalizedOutreachMessage } from "@/lib/outreach/message-generator";
import { saveOutreachDraft } from "@/lib/outreach/outreach-service";
import type { OutreachChannel } from "@/lib/outreach/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  _request: NextRequest,
  contextRoute: { params: Promise<{ id: string }> },
) {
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
    return NextResponse.json({ error: "Permission required." }, { status: 403 });
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return NextResponse.json(
      { error: "Active business unit required." },
      { status: 400 },
    );
  }

  const { id: campaignId } = await contextRoute.params;
  const supabase = await createSupabaseServerClient();

  const { data: campaign } = await supabase
    .from("outreach_campaigns")
    .select("id, channel, template_id, objective")
    .eq("id", campaignId)
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .maybeSingle();

  if (!campaign) {
    return NextResponse.json({ error: "Campaign not found." }, { status: 404 });
  }

  const { data: selected } = await supabase
    .from("outreach_campaign_prospects")
    .select("prospect_id")
    .eq("campaign_id", campaign.id)
    .eq("organization_id", authorized.membership.organization_id)
    .limit(25);

  const prospectIds = (selected ?? []).map((r) => r.prospect_id);
  if (prospectIds.length === 0) {
    return NextResponse.json(
      { error: "No prospects selected in this campaign." },
      { status: 400 },
    );
  }

  let draftedCount = 0;
  const failures: Array<{ prospectId: string; error: string }> = [];

  for (const prospectId of prospectIds) {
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
      prospectId,
      templateId: campaign.template_id ?? undefined,
      channel: campaign.channel as OutreachChannel,
      tone: "consultative",
      customInstructions: campaign.objective ?? undefined,
      mode: "generate",
    });

    if (!generated.ok) {
      failures.push({ prospectId, error: generated.error });
      if (generated.statusCode === 503) {
        return NextResponse.json(
          { error: generated.error, draftedCount, failures },
          { status: 503 },
        );
      }
      continue;
    }

    const saved = await saveOutreachDraft({
      supabase,
      organizationId: authorized.membership.organization_id,
      businessUnitId: context.activeUnit.id,
      userId: authorized.user.id,
      prospectId,
      campaignId: campaign.id,
      templateId: campaign.template_id ?? null,
      channel: campaign.channel as OutreachChannel,
      subject: generated.draft.subject,
      body: generated.draft.body,
      tone: "consultative",
      cta: generated.draft.cta,
      voiceScript: generated.draft.voiceScript,
      personalizationContext: generated.personalizationContext,
    });

    if (saved.ok) {
      draftedCount += 1;
      await supabase
        .from("outreach_campaign_prospects")
        .update({ status: "drafted" })
        .eq("campaign_id", campaign.id)
        .eq("prospect_id", prospectId);
    } else {
      failures.push({ prospectId, error: saved.error });
    }
  }

  return NextResponse.json({
    draftedCount,
    totalProspects: prospectIds.length,
    failures,
    note: "All generated messages are saved as Draft and require human approval before sending.",
  });
}
