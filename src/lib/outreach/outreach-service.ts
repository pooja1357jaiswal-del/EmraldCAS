import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  processInboundProspectReply,
  stopSequencesForProspect,
} from "../follow-ups/reply-service";
import { computeOutreachContentHash } from "./approval-service";
import { checkCommunicationEligibility } from "./compliance-service";
import { getOutreachProvider } from "./providers/registry";
import type { OutreachChannel, VoiceScript } from "./types";

function channelToActivityType(channel: OutreachChannel): string {
  if (channel === "email") return "email";
  if (channel === "whatsapp") return "whatsapp";
  if (channel === "instagram") return "instagram_message";
  if (channel === "linkedin") return "linkedin_message";
  return "call";
}

export async function saveOutreachDraft(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  userId: string;
  messageId?: string;
  prospectId: string;
  contactId?: string | null;
  campaignId?: string | null;
  templateId?: string | null;
  parentMessageId?: string | null;
  channel: OutreachChannel;
  subject?: string | null;
  body: string;
  tone: string;
  cta?: string | null;
  variantLabel?: string;
  voiceScript?: VoiceScript | null;
  personalizationContext?: Record<string, unknown>;
  nextFollowUpAt?: string | null;
}): Promise<
  | { ok: true; messageId: string; approvalInvalidated: boolean }
  | { ok: false; statusCode: number; error: string }
> {
  const contentHash = computeOutreachContentHash({
    channel: params.channel,
    subject: params.subject,
    body: params.body,
    voiceScript: params.voiceScript,
  });
  const nowIso = new Date().toISOString();

  if (params.messageId) {
    const { data: existing } = await params.supabase
      .from("outreach_messages")
      .select("id, status, approved_content_hash, subject, body, channel")
      .eq("id", params.messageId)
      .eq("organization_id", params.organizationId)
      .eq("business_unit_id", params.businessUnitId)
      .maybeSingle();

    if (!existing) {
      return { ok: false, statusCode: 404, error: "Message draft not found." };
    }
    if (["sending", "sent", "delivered"].includes(existing.status)) {
      return {
        ok: false,
        statusCode: 409,
        error: "Sent or delivered messages cannot be edited.",
      };
    }

    const wasApproved = ["approved", "scheduled"].includes(existing.status);
    const wasRejected = existing.status === "rejected";
    const contentChanged = existing.approved_content_hash !== contentHash;
    const approvalInvalidated = wasApproved && contentChanged;

    const { error } = await params.supabase
      .from("outreach_messages")
      .update({
        contact_id: params.contactId || null,
        channel: params.channel,
        subject: params.subject || null,
        body: params.body,
        voice_script: params.voiceScript ?? null,
        tone: params.tone,
        cta: params.cta || null,
        variant_label: params.variantLabel || "v1",
        content_hash: contentHash,
        // Editing resets approval (if approved) or moves rejected edits back to draft
        status:
          approvalInvalidated || wasApproved || wasRejected
            ? "draft"
            : existing.status,
        conversation_status: "draft",
        approved_by: null,
        approved_at: null,
        approved_content_hash: null,
        next_follow_up_at: params.nextFollowUpAt || null,
        updated_by: params.userId,
      })
      .eq("id", existing.id)
      .eq("organization_id", params.organizationId);

    if (error) {
      return {
        ok: false,
        statusCode: 500,
        error: `Could not update draft: ${error.message}`,
      };
    }

    await params.supabase.from("outreach_events").insert({
      organization_id: params.organizationId,
      business_unit_id: params.businessUnitId,
      message_id: existing.id,
      prospect_id: params.prospectId,
      event_type: approvalInvalidated ? "approval_invalidated" : "edited",
      actor_id: params.userId,
      occurred_at: nowIso,
      payload: { contentHash, approvalInvalidated },
    });

    if (approvalInvalidated) {
      await params.supabase.from("outreach_approvals").insert({
        organization_id: params.organizationId,
        business_unit_id: params.businessUnitId,
        message_id: existing.id,
        decision: "invalidated_by_edit",
        decided_by: params.userId,
        decided_at: nowIso,
        content_hash: contentHash,
        approved_subject: params.subject || null,
        approved_body: params.body,
        notes: "Content edited after approval; re-approval required.",
      });
    }

    // Keep any linked follow-up task synchronized when draft content/approval changes
    try {
      await params.supabase
        .from("follow_up_tasks")
        .update({
          generated_subject: params.subject || null,
          generated_draft: params.body,
          voice_script: params.voiceScript ?? null,
          ...(approvalInvalidated || wasApproved || wasRejected
            ? { status: "draft", approval_status: "draft" }
            : {}),
          updated_by: params.userId,
        })
        .eq("outreach_message_id", existing.id)
        .eq("organization_id", params.organizationId);
    } catch {
      // Safe if follow_up_tasks migration is not yet applied
    }

    return { ok: true, messageId: existing.id, approvalInvalidated };
  }

  const { data: inserted, error } = await params.supabase
    .from("outreach_messages")
    .insert({
      organization_id: params.organizationId,
      business_unit_id: params.businessUnitId,
      campaign_id: params.campaignId || null,
      prospect_id: params.prospectId,
      contact_id: params.contactId || null,
      template_id: params.templateId || null,
      parent_message_id: params.parentMessageId || null,
      channel: params.channel,
      direction: "outbound",
      status: "draft",
      subject: params.subject || null,
      body: params.body,
      voice_script: params.voiceScript ?? null,
      tone: params.tone,
      cta: params.cta || null,
      variant_label: params.variantLabel || "v1",
      personalization_context: params.personalizationContext ?? {},
      content_hash: contentHash,
      next_follow_up_at: params.nextFollowUpAt || null,
      conversation_status: "draft",
      assigned_salesperson: params.userId,
      created_by: params.userId,
      updated_by: params.userId,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    return {
      ok: false,
      statusCode: 500,
      error: `Could not create outreach draft: ${error?.message ?? "unknown error"}`,
    };
  }

  await params.supabase.from("outreach_events").insert({
    organization_id: params.organizationId,
    business_unit_id: params.businessUnitId,
    message_id: inserted.id,
    prospect_id: params.prospectId,
    event_type: "created",
    actor_id: params.userId,
    occurred_at: nowIso,
    payload: { channel: params.channel, contentHash },
  });

  return { ok: true, messageId: inserted.id, approvalInvalidated: false };
}

export async function dispatchApprovedOutreachMessage(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  actorId: string;
  actorRole: string;
  messageId: string;
  scheduledAt?: string;
  manualConfirmation?: boolean;
}): Promise<
  | {
      ok: true;
      status: "sent" | "scheduled";
      provider: string;
      providerMessageId?: string;
      warnings: string[];
    }
  | { ok: false; statusCode: number; error: string; reasons?: string[] }
> {
  if (!["owner", "admin", "manager", "sales"].includes(params.actorRole)) {
    return {
      ok: false,
      statusCode: 403,
      error: "Only owner, admin, manager, or sales roles can dispatch messages.",
    };
  }

  const { data: msg, error: loadErr } = await params.supabase
    .from("outreach_messages")
    .select(
      "id, prospect_id, contact_id, campaign_id, channel, status, subject, body, voice_script, content_hash, approved_content_hash, approved_by, approved_at, follow_up_count, initial_outreach_at, idempotency_key",
    )
    .eq("id", params.messageId)
    .eq("organization_id", params.organizationId)
    .eq("business_unit_id", params.businessUnitId)
    .maybeSingle();

  if (loadErr || !msg) {
    return { ok: false, statusCode: 404, error: "Outreach message not found." };
  }

  // 1. Duplicate-send & status protection
  if (["sending", "sent", "delivered"].includes(msg.status)) {
    return {
      ok: false,
      statusCode: 409,
      error: `Duplicate send blocked: message is already ${msg.status}.`,
    };
  }

  // 2. Mandatory human approval & content integrity check
  const currentHash = computeOutreachContentHash({
    channel: msg.channel as OutreachChannel,
    subject: msg.subject,
    body: msg.body,
    voiceScript: msg.voice_script as VoiceScript | null,
  });
  if (
    !["approved", "scheduled"].includes(msg.status) ||
    !msg.approved_by ||
    !msg.approved_at ||
    msg.approved_content_hash !== currentHash
  ) {
    return {
      ok: false,
      statusCode: 403,
      error:
        "Message must be explicitly approved, and its content must match the approved hash before sending.",
    };
  }

  // 3. Consent, opt-out, suppression, TRAI/DPDP & rate-limit eligibility check
  const eligibility = await checkCommunicationEligibility({
    supabase: params.supabase,
    organizationId: params.organizationId,
    businessUnitId: params.businessUnitId,
    prospectId: msg.prospect_id,
    contactId: msg.contact_id,
    channel: msg.channel as OutreachChannel,
  });

  if (!eligibility.eligible || !eligibility.destination) {
    return {
      ok: false,
      statusCode: 422,
      error:
        eligibility.reasons[0] ??
        "Contact is ineligible for communication under compliance rules.",
      reasons: eligibility.reasons,
    };
  }

  const nowIso = new Date().toISOString();

  // Optional scheduling
  if (params.scheduledAt) {
    const schedDate = new Date(params.scheduledAt);
    if (Number.isNaN(schedDate.getTime()) || schedDate.getTime() <= Date.now()) {
      return {
        ok: false,
        statusCode: 400,
        error: "Scheduled time must be a valid future timestamp.",
      };
    }
    await params.supabase
      .from("outreach_messages")
      .update({
        status: "scheduled",
        scheduled_at: schedDate.toISOString(),
        updated_by: params.actorId,
      })
      .eq("id", msg.id)
      .eq("organization_id", params.organizationId);

    await params.supabase.from("outreach_events").insert({
      organization_id: params.organizationId,
      business_unit_id: params.businessUnitId,
      message_id: msg.id,
      prospect_id: msg.prospect_id,
      event_type: "scheduled",
      actor_id: params.actorId,
      occurred_at: nowIso,
      payload: { scheduledAt: schedDate.toISOString() },
    });

    return {
      ok: true,
      status: "scheduled",
      provider: "scheduler",
      warnings: eligibility.warnings,
    };
  }

  // 4. Atomic claim to prevent concurrent duplicate sends
  const idempotencyKey =
    msg.idempotency_key || `outreach-${msg.id}-${currentHash.slice(0, 12)}`;

  const { data: claimed } = await params.supabase
    .from("outreach_messages")
    .update({
      status: "sending",
      idempotency_key: idempotencyKey,
      updated_by: params.actorId,
    })
    .eq("id", msg.id)
    .eq("organization_id", params.organizationId)
    .in("status", ["approved", "scheduled"])
    .select("id")
    .maybeSingle();

  if (!claimed) {
    return {
      ok: false,
      statusCode: 409,
      error: "Message send is already in progress or completed.",
    };
  }

  const provider = getOutreachProvider(msg.channel as OutreachChannel);
  let sendResult;

  const allowsManualConfirmation =
    msg.channel === "linkedin" ||
    msg.channel === "voice" ||
    (msg.channel === "instagram" && provider.getStatus().providerName === "instagram_manual");

  if (params.manualConfirmation && !allowsManualConfirmation) {
    return {
      ok: false,
      statusCode: 400,
      error:
        "Manual confirmation is not allowed for automated email or WhatsApp channels. Use the configured provider.",
    };
  }

  if (params.manualConfirmation && allowsManualConfirmation) {
    // Explicit manual send log for channels like LinkedIn/Instagram/Voice copy
    sendResult = {
      ok: true,
      provider: `${msg.channel}_manual_confirmed`,
      providerMessageId: `manual-${msg.id}`,
      providerStatus: "sent_manually",
    };
  } else {
    sendResult = await provider.send({
      to: eligibility.destination,
      subject: msg.subject,
      body: msg.body,
      voiceScript: msg.voice_script as VoiceScript | null,
      idempotencyKey,
      metadata: {
        organizationId: params.organizationId,
        businessUnitId: params.businessUnitId,
        messageId: msg.id,
      },
    });
  }

  if (!sendResult.ok) {
    await params.supabase
      .from("outreach_messages")
      .update({
        status: "failed",
        provider: sendResult.provider,
        error_message: sendResult.error ?? "Provider dispatch failed.",
        failed_at: nowIso,
        last_outcome: "send_failed",
        updated_by: params.actorId,
      })
      .eq("id", msg.id)
      .eq("organization_id", params.organizationId);

    await params.supabase.from("outreach_events").insert({
      organization_id: params.organizationId,
      business_unit_id: params.businessUnitId,
      message_id: msg.id,
      prospect_id: msg.prospect_id,
      event_type: "failed",
      provider: sendResult.provider,
      actor_id: params.actorId,
      occurred_at: nowIso,
      payload: { error: sendResult.error ?? "Provider failed" },
    });

    return {
      ok: false,
      statusCode: 502,
      error: sendResult.error ?? "Provider dispatch failed.",
    };
  }

  const nextFollowUp = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const initialOutreachAt = msg.initial_outreach_at ?? nowIso;

  await params.supabase
    .from("outreach_messages")
    .update({
      status: "sent",
      conversation_status: "sent",
      provider: sendResult.provider,
      provider_message_id: sendResult.providerMessageId ?? null,
      provider_status: sendResult.providerStatus ?? "sent",
      error_message: null,
      sent_at: nowIso,
      initial_outreach_at: initialOutreachAt,
      last_message_at: nowIso,
      next_follow_up_at: nextFollowUp,
      last_outcome: "sent_awaiting_reply",
      updated_by: params.actorId,
    })
    .eq("id", msg.id)
    .eq("organization_id", params.organizationId);

  await params.supabase.from("outreach_events").insert({
    organization_id: params.organizationId,
    business_unit_id: params.businessUnitId,
    message_id: msg.id,
    prospect_id: msg.prospect_id,
    event_type: "sent",
    provider: sendResult.provider,
    provider_event_id: sendResult.providerMessageId
      ? `send:${sendResult.providerMessageId}`
      : null,
    actor_id: params.actorId,
    occurred_at: nowIso,
    payload: {
      providerMessageId: sendResult.providerMessageId ?? null,
      destination: eligibility.destination,
    },
  });

  // Update existing CRM prospect & activity timeline (no duplicate tables)
  await params.supabase
    .from("prospects")
    .update({
      last_contacted_at: nowIso,
      next_follow_up_at: nextFollowUp,
    })
    .eq("id", msg.prospect_id)
    .eq("organization_id", params.organizationId);

  await params.supabase.from("activities").insert({
    organization_id: params.organizationId,
    business_unit_id: params.businessUnitId,
    prospect_id: msg.prospect_id,
    contact_id: msg.contact_id ?? null,
    activity_type: channelToActivityType(msg.channel as OutreachChannel),
    title: `Outreach sent via ${msg.channel}`,
    description: msg.subject
      ? `${msg.subject}\n\n${msg.body.slice(0, 400)}`
      : msg.body.slice(0, 400),
    outcome: sendResult.providerStatus ?? "sent",
    metadata: {
      outreachMessageId: msg.id,
      provider: sendResult.provider,
      providerMessageId: sendResult.providerMessageId ?? null,
    },
    performed_by: params.actorId,
    occurred_at: nowIso,
  });

  if (msg.campaign_id) {
    await params.supabase
      .from("outreach_campaign_prospects")
      .update({ status: "sent" })
      .eq("campaign_id", msg.campaign_id)
      .eq("prospect_id", msg.prospect_id);
  }

  return {
    ok: true,
    status: "sent",
    provider: sendResult.provider,
    providerMessageId: sendResult.providerMessageId,
    warnings: eligibility.warnings,
  };
}

export function verifyWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null;
  secret: string | undefined;
}): boolean {
  if (!params.secret) return false;
  if (!params.signatureHeader) return false;
  const cleanedSig = params.signatureHeader
    .replace(/^sha256=/i, "")
    .trim();
  const expected = createHmac("sha256", params.secret)
    .update(params.rawBody, "utf8")
    .digest("hex");

  const a = Buffer.from(cleanedSig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function recordProviderWebhookEvent(params: {
  supabase: SupabaseClient;
  provider: string;
  providerEventId: string;
  providerMessageId: string;
  eventType: "delivered" | "bounced" | "failed" | "replied" | "opted_out";
  occurredAt?: string;
  payload: Record<string, unknown>;
}): Promise<{ ok: true; duplicate: boolean } | { ok: false; error: string }> {
  const occurredAt = params.occurredAt || new Date().toISOString();

  // Check idempotency first
  const { data: existingEvent } = await params.supabase
    .from("outreach_events")
    .select("id")
    .eq("provider", params.provider)
    .eq("provider_event_id", params.providerEventId)
    .maybeSingle();

  if (existingEvent) {
    return { ok: true, duplicate: true };
  }

  const { data: msg } = await params.supabase
    .from("outreach_messages")
    .select("id, organization_id, business_unit_id, prospect_id, contact_id, channel, assigned_salesperson")
    .eq("provider_message_id", params.providerMessageId)
    .maybeSingle();

  if (!msg) {
    return {
      ok: false,
      error: "No matching outreach message found for provider_message_id.",
    };
  }

  const { error: eventErr } = await params.supabase.from("outreach_events").insert({
    organization_id: msg.organization_id,
    business_unit_id: msg.business_unit_id,
    message_id: msg.id,
    prospect_id: msg.prospect_id,
    event_type: params.eventType,
    provider: params.provider,
    provider_event_id: params.providerEventId,
    payload: params.payload,
    occurred_at: occurredAt,
  });

  if (eventErr) {
    if (eventErr.code === "23505") {
      return { ok: true, duplicate: true };
    }
    return { ok: false, error: eventErr.message };
  }

  const patch: Record<string, unknown> = {};
  if (params.eventType === "delivered") {
    patch.status = "delivered";
    patch.delivered_at = occurredAt;
    patch.conversation_status = "delivered";
    patch.last_outcome = "delivered";
  } else if (params.eventType === "bounced" || params.eventType === "failed") {
    patch.status = "failed";
    patch.failed_at = occurredAt;
    patch.last_outcome = params.eventType;
    patch.error_message = String(
      params.payload.reason ?? params.payload.error ?? params.eventType,
    );
  } else if (params.eventType === "replied") {
    patch.replied_at = occurredAt;
    patch.last_message_at = occurredAt;
    patch.conversation_status = "replied";
    patch.last_outcome = "replied";

    const replyBody = String(
      params.payload.text ??
        params.payload.body ??
        params.payload.message ??
        "Prospect replied via provider webhook.",
    );
    try {
      await processInboundProspectReply({
        supabase: params.supabase,
        organizationId: msg.organization_id,
        businessUnitId: msg.business_unit_id,
        prospectId: msg.prospect_id,
        contactId: msg.contact_id ?? null,
        relatedOutboundMessageId: msg.id,
        channel: msg.channel as OutreachChannel,
        replyText: replyBody,
        useAiClassification: true,
      });
    } catch {
      // Non-fatal if follow-up tables are unavailable
    }
  } else if (params.eventType === "opted_out") {
    patch.conversation_status = "opted_out";
    patch.last_outcome = "opted_out";
    try {
      await stopSequencesForProspect({
        supabase: params.supabase,
        organizationId: msg.organization_id,
        businessUnitId: msg.business_unit_id,
        prospectId: msg.prospect_id,
        reason: "stopped_opt_out",
        note: `Opted out via ${params.provider} webhook`,
      });
    } catch {
      // Non-fatal if follow-up tables are unavailable
    }
    let existingPrefQuery = params.supabase
      .from("communication_preferences")
      .select("id")
      .eq("organization_id", msg.organization_id)
      .eq("prospect_id", msg.prospect_id)
      .eq("channel", msg.channel);
    existingPrefQuery = msg.contact_id
      ? existingPrefQuery.eq("contact_id", msg.contact_id)
      : existingPrefQuery.is("contact_id", null);
    const { data: existingPref } = await existingPrefQuery.maybeSingle();

    const prefValues = {
      organization_id: msg.organization_id,
      business_unit_id: msg.business_unit_id,
      prospect_id: msg.prospect_id,
      contact_id: msg.contact_id ?? null,
      channel: msg.channel,
      consent_status: "withdrawn",
      opted_out: true,
      opted_out_at: occurredAt,
      suppressed: true,
      suppression_reason: `Opted out via ${params.provider} webhook`,
    };
    if (existingPref) {
      await params.supabase
        .from("communication_preferences")
        .update(prefValues)
        .eq("id", existingPref.id);
    } else {
      await params.supabase.from("communication_preferences").insert(prefValues);
    }
    await params.supabase
      .from("prospect_preferences")
      .update({
        opted_out: true,
        opted_out_at: occurredAt,
        suppressed: true,
        suppression_reason: `Opted out via ${params.provider} webhook`,
      })
      .eq("prospect_id", msg.prospect_id)
      .eq("organization_id", msg.organization_id);

    await params.supabase
      .from("follow_up_enrollments")
      .update({
        status: "stopped_opt_out",
        stopped_at: occurredAt,
        stop_reason: "Prospect opted out",
      })
      .eq("organization_id", msg.organization_id)
      .eq("business_unit_id", msg.business_unit_id)
      .eq("prospect_id", msg.prospect_id)
      .in("status", ["active", "paused"]);

    await params.supabase
      .from("follow_up_tasks")
      .update({
        status: "cancelled",
        failure_reason: "Prospect opted out",
      })
      .eq("organization_id", msg.organization_id)
      .eq("business_unit_id", msg.business_unit_id)
      .eq("prospect_id", msg.prospect_id)
      .in("status", ["pending", "due", "overdue", "draft", "pending_approval", "approved", "scheduled", "paused"]);
  }

  if (Object.keys(patch).length > 0) {
    await params.supabase
      .from("outreach_messages")
      .update(patch)
      .eq("id", msg.id)
      .eq("organization_id", msg.organization_id);
  }

  if (params.eventType === "replied" || params.eventType === "opted_out") {
    const replyNotification =
      params.eventType === "replied"
        ? {
            notification_type: "prospect_reply",
            title: "Prospect replied",
            body: "A genuine provider reply was recorded. Pending follow-ups were stopped.",
            severity: "warning",
            dedupe_key: `prospect-reply:${msg.id}:${params.providerEventId}`,
          }
        : {
            notification_type: "follow_up_failed",
            title: "Prospect opted out",
            body: "The prospect was opted out and future follow-ups were cancelled.",
            severity: "urgent",
            dedupe_key: `prospect-optout:${msg.id}:${params.providerEventId}`,
          };

    await params.supabase.from("follow_up_notifications").insert({
      organization_id: msg.organization_id,
      business_unit_id: msg.business_unit_id,
      recipient_user_id: msg.assigned_salesperson ?? null,
      prospect_id: msg.prospect_id,
      message_id: msg.id,
      ...replyNotification,
    });
  }

  return { ok: true, duplicate: false };
}
