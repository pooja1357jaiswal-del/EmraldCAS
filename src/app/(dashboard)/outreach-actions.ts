"use server";

import { revalidatePath } from "next/cache";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { extractTemplateVariables } from "@/lib/knowledge/schemas";
import { processApprovalDecisions } from "@/lib/outreach/approval-service";
import { saveOutreachDraft } from "@/lib/outreach/outreach-service";
import { getOutreachProvider } from "@/lib/outreach/providers/registry";
import {
  approvalDecisionSchema,
  communicationPreferenceSchema,
  complianceSettingsSchema,
  createCampaignSchema,
  outreachChannelEnum,
  saveDraftMessageSchema,
} from "@/lib/outreach/schemas";
import type { OutreachChannel } from "@/lib/outreach/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type OutreachActionState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string[]>;
};

const WRITE_ROLES: Array<
  "owner" | "admin" | "manager" | "sales" | "researcher"
> = ["owner", "admin", "manager", "sales", "researcher"];
const ADMIN_ROLES: Array<"owner" | "admin" | "manager"> = [
  "owner",
  "admin",
  "manager",
];

function formValues(formData: FormData) {
  const raw = Object.fromEntries(formData.entries());
  return {
    ...raw,
    optedOut: raw.optedOut === "on" || raw.optedOut === "true",
    suppressed: raw.suppressed === "on" || raw.suppressed === "true",
    traiDndChecked:
      raw.traiDndChecked === "on" || raw.traiDndChecked === "true",
    dpdpNoticeProvided:
      raw.dpdpNoticeProvided === "on" || raw.dpdpNoticeProvided === "true",
    enforceExplicitConsent:
      raw.enforceExplicitConsent === "on" ||
      raw.enforceExplicitConsent === "true",
    enforceTraiDndIndia:
      raw.enforceTraiDndIndia === "on" || raw.enforceTraiDndIndia === "true",
    enforceDpdpNotice:
      raw.enforceDpdpNotice === "on" || raw.enforceDpdpNotice === "true",
  };
}

export async function saveOutreachDraftAction(
  _previousState: OutreachActionState,
  formData: FormData,
): Promise<OutreachActionState> {
  const raw = formValues(formData) as Record<string, unknown>;
  let voiceScript = null;
  if (typeof raw.voiceScriptJson === "string" && raw.voiceScriptJson.trim()) {
    try {
      voiceScript = JSON.parse(raw.voiceScriptJson);
    } catch {
      return { error: "Invalid voice script JSON." };
    }
  }

  const parsed = saveDraftMessageSchema.safeParse({
    ...raw,
    voiceScript,
  });

  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      error: parsed.error.issues[0]?.message,
    };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required to save outreach drafts." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return { error: "Select an active business unit first." };
  }

  const supabase = await createSupabaseServerClient();
  const result = await saveOutreachDraft({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
    userId: authorized.user.id,
    messageId: parsed.data.messageId || undefined,
    prospectId: parsed.data.prospectId,
    contactId: parsed.data.contactId || null,
    campaignId: parsed.data.campaignId || null,
    templateId: parsed.data.templateId || null,
    parentMessageId: parsed.data.parentMessageId || null,
    channel: parsed.data.channel,
    subject: parsed.data.subject || null,
    body: parsed.data.body,
    tone: parsed.data.tone,
    cta: parsed.data.cta || null,
    variantLabel: parsed.data.variantLabel,
    voiceScript: parsed.data.voiceScript ?? null,
    nextFollowUpAt: parsed.data.nextFollowUpAt || null,
  });

  if (!result.ok) {
    return { error: result.error };
  }

  revalidatePath("/outreach");
  return {
    success: result.approvalInvalidated
      ? "Draft updated. Previous approval was invalidated — resubmit for approval before sending."
      : "Outreach draft saved.",
  };
}

export async function submitApprovalDecisionAction(input: {
  messageIds: string[];
  decision: "submit" | "approve" | "reject" | "cancel";
  notes?: string;
}): Promise<OutreachActionState> {
  const parsed = approvalDecisionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid decision." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Authentication or permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return { error: "Select an active business unit first." };
  }

  const supabase = await createSupabaseServerClient();
  const res = await processApprovalDecisions({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
    actorId: authorized.user.id,
    actorRole: authorized.membership.role,
    messageIds: parsed.data.messageIds,
    decision: parsed.data.decision,
    notes: parsed.data.notes || undefined,
  });

  if (!res.ok) {
    return { error: res.error };
  }

  revalidatePath("/outreach");
  return {
    success: `${res.processedCount} message(s) updated (${parsed.data.decision}).`,
  };
}

export async function createOutreachCampaignAction(
  _previousState: OutreachActionState,
  formData: FormData,
): Promise<OutreachActionState> {
  const prospectIds = formData
    .getAll("prospectIds")
    .map((v) => String(v))
    .filter(Boolean);

  const parsed = createCampaignSchema.safeParse({
    ...formValues(formData),
    prospectIds,
  });

  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      error: parsed.error.issues[0]?.message,
    };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required to create campaigns." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return { error: "Select an active business unit first." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: campaign, error } = await supabase
    .from("outreach_campaigns")
    .insert({
      organization_id: authorized.membership.organization_id,
      business_unit_id: context.activeUnit.id,
      name: parsed.data.name,
      target_audience: parsed.data.targetAudience || null,
      channel: parsed.data.channel,
      objective: parsed.data.objective || null,
      template_id: parsed.data.templateId || null,
      assigned_owner: parsed.data.assignedOwner || authorized.user.id,
      min_lead_score: parsed.data.minLeadScore,
      start_date: parsed.data.startDate || null,
      end_date: parsed.data.endDate || null,
      status: "draft",
      created_by: authorized.user.id,
      updated_by: authorized.user.id,
    })
    .select("id")
    .single();

  if (error || !campaign) {
    return { error: "Outreach campaign could not be created." };
  }

  if (parsed.data.prospectIds.length > 0) {
    const { data: prospects } = await supabase
      .from("prospects")
      .select("id, lead_score")
      .eq("organization_id", authorized.membership.organization_id)
      .eq("business_unit_id", context.activeUnit.id)
      .in("id", parsed.data.prospectIds);

    if ((prospects ?? []).length > 0) {
      await supabase.from("outreach_campaign_prospects").insert(
        (prospects ?? []).map((p) => ({
          organization_id: authorized.membership.organization_id,
          business_unit_id: context.activeUnit!.id,
          campaign_id: campaign.id,
          prospect_id: p.id,
          lead_score_snapshot: p.lead_score ?? 0,
          status: "selected",
          added_by: authorized.user.id,
        })),
      );
    }
  }

  revalidatePath("/outreach");
  return {
    success: `Campaign created with ${parsed.data.prospectIds.length} selected prospect(s).`,
  };
}

export async function updateCommunicationPreferenceAction(
  _previousState: OutreachActionState,
  formData: FormData,
): Promise<OutreachActionState> {
  const parsed = communicationPreferenceSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      error: parsed.error.issues[0]?.message,
    };
  }

  if (parsed.data.suppressed && !parsed.data.suppressionReason?.trim()) {
    return { error: "Suppression reason is required when suppressing a contact." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required to update communication preferences." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return { error: "Select an active business unit first." };
  }

  const supabase = await createSupabaseServerClient();
  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;
  const nowIso = new Date().toISOString();

  let existingQuery = supabase
    .from("communication_preferences")
    .select("id")
    .eq("organization_id", orgId)
    .eq("prospect_id", parsed.data.prospectId)
    .eq("channel", parsed.data.channel);
  existingQuery = parsed.data.contactId
    ? existingQuery.eq("contact_id", parsed.data.contactId)
    : existingQuery.is("contact_id", null);
  const { data: existing } = await existingQuery.maybeSingle();

  const rowValues = {
    organization_id: orgId,
    business_unit_id: buId,
    prospect_id: parsed.data.prospectId,
    contact_id: parsed.data.contactId || null,
    channel: parsed.data.channel,
    consent_status: parsed.data.optedOut
      ? "withdrawn"
      : parsed.data.consentStatus,
    lawful_basis: parsed.data.lawfulBasis,
    consent_source: parsed.data.consentSource || null,
    consent_timestamp:
      parsed.data.consentStatus === "granted" ? nowIso : null,
    opted_out: parsed.data.optedOut,
    opted_out_at: parsed.data.optedOut ? nowIso : null,
    suppressed: parsed.data.suppressed,
    suppression_reason: parsed.data.suppressed
      ? parsed.data.suppressionReason
      : null,
    country_code: parsed.data.countryCode.toUpperCase(),
    trai_dnd_checked: parsed.data.traiDndChecked,
    trai_template_id: parsed.data.traiTemplateId || null,
    dpdp_notice_provided: parsed.data.dpdpNoticeProvided,
    updated_by: authorized.user.id,
  };

  const { error } = existing
    ? await supabase
        .from("communication_preferences")
        .update(rowValues)
        .eq("id", existing.id)
    : await supabase.from("communication_preferences").insert(rowValues);

  if (error) {
    return { error: "Could not save communication preference." };
  }

  // Sync prospect-level opt-out/suppression into existing CRM prospect_preferences
  if (parsed.data.channel === "all" || parsed.data.optedOut || parsed.data.suppressed) {
    await supabase.from("prospect_preferences").upsert(
      {
        prospect_id: parsed.data.prospectId,
        organization_id: orgId,
        business_unit_id: buId,
        contact_permission_status: parsed.data.optedOut
          ? "denied"
          : parsed.data.consentStatus === "granted"
            ? "granted"
            : "pending",
        opted_out: parsed.data.optedOut,
        opted_out_at: parsed.data.optedOut ? nowIso : null,
        suppressed: parsed.data.suppressed,
        suppression_reason: parsed.data.suppressed
          ? parsed.data.suppressionReason
          : null,
        data_source: parsed.data.consentSource || null,
      },
      { onConflict: "prospect_id" },
    );
  }

  revalidatePath("/outreach");
  revalidatePath(`/crm/prospects/${parsed.data.prospectId}`);
  return { success: "Communication & compliance preferences updated." };
}

export async function updateComplianceSettingsAction(
  _previousState: OutreachActionState,
  formData: FormData,
): Promise<OutreachActionState> {
  const parsed = complianceSettingsSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid settings." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(ADMIN_ROLES);
  } catch {
    return { error: "Manager, admin, or owner role required." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("outreach_compliance_settings").upsert(
    {
      organization_id: authorized.membership.organization_id,
      default_country_code: parsed.data.defaultCountryCode.toUpperCase(),
      enforce_explicit_consent: parsed.data.enforceExplicitConsent,
      enforce_trai_dnd_india: parsed.data.enforceTraiDndIndia,
      enforce_dpdp_notice: parsed.data.enforceDpdpNotice,
      daily_org_limit: parsed.data.dailyOrgLimit,
      hourly_org_limit: parsed.data.hourlyOrgLimit,
      per_prospect_cooldown_hours: parsed.data.perProspectCooldownHours,
      quiet_hours_start: parsed.data.quietHoursStart,
      quiet_hours_end: parsed.data.quietHoursEnd,
      timezone: parsed.data.timezone,
      updated_by: authorized.user.id,
    },
    { onConflict: "organization_id" },
  );

  if (error) return { error: "Could not save compliance settings." };
  revalidatePath("/outreach");
  return { success: "Compliance & rate-limit settings saved." };
}

export async function saveDraftAsTemplateAction(input: {
  title: string;
  channel: OutreachChannel;
  body: string;
}): Promise<OutreachActionState> {
  if (!input.title.trim() || !input.body.trim()) {
    return { error: "Title and message body are required." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required to save templates." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return { error: "Select an active business unit first." };
  }

  const mappedChannel = input.channel === "voice" ? "call" : input.channel;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("sales_templates").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    title: input.title.trim(),
    channel: mappedChannel,
    four_cs_stage: "connection",
    template_text: input.body,
    variables: extractTemplateVariables(input.body),
    source_reference: "Saved from Outreach Composer",
    status: "draft",
    created_by: authorized.user.id,
    updated_by: authorized.user.id,
  });

  if (error) return { error: "Could not save reusable template." };
  revalidatePath("/outreach");
  revalidatePath("/knowledge");
  return { success: "Saved as reusable draft template in Knowledge & Outreach." };
}

export async function verifyChannelProviderAction(
  channelRaw: string,
): Promise<OutreachActionState> {
  const parsed = outreachChannelEnum.safeParse(channelRaw);
  if (!parsed.success) return { error: "Invalid channel." };

  let authorized;
  try {
    authorized = await requireOrganizationRole(ADMIN_ROLES);
  } catch {
    return { error: "Manager, admin, or owner role required to verify integrations." };
  }

  const context = await getActiveBusinessUnitContext();
  const provider = getOutreachProvider(parsed.data);
  const statusSnapshot = provider.getStatus();
  const verification = await provider.verifyConnection();

  const supabase = await createSupabaseServerClient();
  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit?.id ?? null;

  let existingQuery = supabase
    .from("channel_integrations")
    .select("id")
    .eq("organization_id", orgId)
    .eq("channel", parsed.data);
  existingQuery = buId
    ? existingQuery.eq("business_unit_id", buId)
    : existingQuery.is("business_unit_id", null);
  const { data: existing } = await existingQuery.maybeSingle();

  const row = {
    organization_id: orgId,
    business_unit_id: buId,
    channel: parsed.data,
    provider_name: statusSnapshot.providerName,
    display_name: statusSnapshot.displayName,
    connection_status: verification.ok
      ? "verified"
      : statusSnapshot.configured
        ? "error"
        : "not_configured",
    capabilities: statusSnapshot.capabilities,
    config_metadata: {
      senderIdentity: statusSnapshot.senderIdentity,
      webhookEndpoint: statusSnapshot.webhookEndpoint,
    },
    last_verified_at: verification.ok ? new Date().toISOString() : null,
    last_error: verification.ok ? null : verification.detail,
    updated_by: authorized.user.id,
  };

  if (existing) {
    await supabase.from("channel_integrations").update(row).eq("id", existing.id);
  } else {
    await supabase.from("channel_integrations").insert(row);
  }

  revalidatePath("/outreach");
  return verification.ok
    ? { success: verification.detail }
    : { error: verification.detail };
}
