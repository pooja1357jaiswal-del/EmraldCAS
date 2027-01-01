import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OutreachChannel, VoiceScript } from "./types";

export function computeOutreachContentHash(params: {
  channel: OutreachChannel;
  subject?: string | null;
  body: string;
  voiceScript?: VoiceScript | null;
}): string {
  const canonical = JSON.stringify({
    channel: params.channel,
    subject: (params.subject ?? "").trim(),
    body: params.body.trim(),
    voiceScript: params.voiceScript ?? null,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export async function processApprovalDecisions(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  actorId: string;
  actorRole: string;
  messageIds: string[];
  decision: "submit" | "approve" | "reject" | "cancel";
  notes?: string;
}): Promise<
  | { ok: true; processedCount: number; skippedIds: string[] }
  | { ok: false; statusCode: number; error: string }
> {
  if (
    (params.decision === "approve" || params.decision === "reject") &&
    !["owner", "admin", "manager"].includes(params.actorRole)
  ) {
    return {
      ok: false,
      statusCode: 403,
      error: "Only owner, admin, or manager roles can approve or reject outreach messages.",
    };
  }

  const nowIso = new Date().toISOString();
  const skippedIds: string[] = [];
  let processedCount = 0;

  for (const messageId of params.messageIds) {
    const { data: msg } = await params.supabase
      .from("outreach_messages")
      .select(
        "id, prospect_id, channel, status, subject, body, voice_script, content_hash",
      )
      .eq("id", messageId)
      .eq("organization_id", params.organizationId)
      .eq("business_unit_id", params.businessUnitId)
      .maybeSingle();

    if (!msg) {
      skippedIds.push(messageId);
      continue;
    }

    if (params.decision === "submit") {
      if (!["draft", "rejected"].includes(msg.status)) {
        skippedIds.push(messageId);
        continue;
      }
      const { error } = await params.supabase
        .from("outreach_messages")
        .update({
          status: "pending_approval",
          conversation_status: "awaiting_approval",
          updated_by: params.actorId,
        })
        .eq("id", msg.id)
        .eq("organization_id", params.organizationId);
      if (error) {
        skippedIds.push(messageId);
        continue;
      }
      await params.supabase.from("outreach_approvals").insert({
        organization_id: params.organizationId,
        business_unit_id: params.businessUnitId,
        message_id: msg.id,
        decision: "submitted",
        decided_by: params.actorId,
        decided_at: nowIso,
        content_hash: msg.content_hash,
        approved_subject: msg.subject ?? null,
        approved_body: msg.body,
        notes: params.notes || null,
      });
      await params.supabase.from("outreach_events").insert({
        organization_id: params.organizationId,
        business_unit_id: params.businessUnitId,
        message_id: msg.id,
        prospect_id: msg.prospect_id,
        event_type: "submitted_for_approval",
        actor_id: params.actorId,
        occurred_at: nowIso,
        payload: { notes: params.notes || null },
      });
      try {
        await params.supabase
          .from("follow_up_tasks")
          .update({
            status: "pending_approval",
            approval_status: "pending_approval",
            updated_by: params.actorId,
          })
          .eq("outreach_message_id", msg.id)
          .eq("organization_id", params.organizationId);
      } catch {
        // Ignore if follow-up tables not present
      }
      processedCount += 1;
      continue;
    }

    if (params.decision === "approve") {
      if (!["draft", "pending_approval"].includes(msg.status)) {
        skippedIds.push(messageId);
        continue;
      }
      const verifiedHash = computeOutreachContentHash({
        channel: msg.channel as OutreachChannel,
        subject: msg.subject,
        body: msg.body,
        voiceScript: msg.voice_script as VoiceScript | null,
      });
      const { error } = await params.supabase
        .from("outreach_messages")
        .update({
          status: "approved",
          conversation_status: "ready_to_send",
          content_hash: verifiedHash,
          approved_content_hash: verifiedHash,
          approved_by: params.actorId,
          approved_at: nowIso,
          rejected_by: null,
          rejected_at: null,
          rejection_reason: null,
          updated_by: params.actorId,
        })
        .eq("id", msg.id)
        .eq("organization_id", params.organizationId);
      if (error) {
        skippedIds.push(messageId);
        continue;
      }
      await params.supabase.from("outreach_approvals").insert({
        organization_id: params.organizationId,
        business_unit_id: params.businessUnitId,
        message_id: msg.id,
        decision: "approved",
        decided_by: params.actorId,
        decided_at: nowIso,
        content_hash: verifiedHash,
        approved_subject: msg.subject ?? null,
        approved_body: msg.body,
        notes: params.notes || null,
      });
      await params.supabase.from("outreach_events").insert({
        organization_id: params.organizationId,
        business_unit_id: params.businessUnitId,
        message_id: msg.id,
        prospect_id: msg.prospect_id,
        event_type: "approved",
        actor_id: params.actorId,
        occurred_at: nowIso,
        payload: { contentHash: verifiedHash, notes: params.notes || null },
      });
      try {
        await params.supabase
          .from("follow_up_tasks")
          .update({
            status: "approved",
            approval_status: "approved",
            updated_by: params.actorId,
          })
          .eq("outreach_message_id", msg.id)
          .eq("organization_id", params.organizationId);
      } catch {
        // Ignore if follow-up tables not present
      }
      processedCount += 1;
      continue;
    }

    if (params.decision === "reject") {
      if (!["draft", "pending_approval", "approved"].includes(msg.status)) {
        skippedIds.push(messageId);
        continue;
      }
      const { error } = await params.supabase
        .from("outreach_messages")
        .update({
          status: "rejected",
          conversation_status: "draft",
          approved_by: null,
          approved_at: null,
          approved_content_hash: null,
          rejected_by: params.actorId,
          rejected_at: nowIso,
          rejection_reason: params.notes || "Rejected by reviewer",
          updated_by: params.actorId,
        })
        .eq("id", msg.id)
        .eq("organization_id", params.organizationId);
      if (error) {
        skippedIds.push(messageId);
        continue;
      }
      await params.supabase.from("outreach_approvals").insert({
        organization_id: params.organizationId,
        business_unit_id: params.businessUnitId,
        message_id: msg.id,
        decision: "rejected",
        decided_by: params.actorId,
        decided_at: nowIso,
        content_hash: msg.content_hash,
        approved_subject: msg.subject ?? null,
        approved_body: msg.body,
        notes: params.notes || null,
      });
      await params.supabase.from("outreach_events").insert({
        organization_id: params.organizationId,
        business_unit_id: params.businessUnitId,
        message_id: msg.id,
        prospect_id: msg.prospect_id,
        event_type: "rejected",
        actor_id: params.actorId,
        occurred_at: nowIso,
        payload: { reason: params.notes || null },
      });
      try {
        await params.supabase
          .from("follow_up_tasks")
          .update({
            status: "draft",
            approval_status: "rejected",
            failure_reason: params.notes || "Rejected by reviewer",
            updated_by: params.actorId,
          })
          .eq("outreach_message_id", msg.id)
          .eq("organization_id", params.organizationId);
      } catch {
        // Ignore if follow-up tables not present
      }
      processedCount += 1;
      continue;
    }

    if (params.decision === "cancel") {
      if (["sent", "delivered", "cancelled"].includes(msg.status)) {
        skippedIds.push(messageId);
        continue;
      }
      const { error } = await params.supabase
        .from("outreach_messages")
        .update({
          status: "cancelled",
          conversation_status: "closed",
          updated_by: params.actorId,
        })
        .eq("id", msg.id)
        .eq("organization_id", params.organizationId);
      if (error) {
        skippedIds.push(messageId);
        continue;
      }
      await params.supabase.from("outreach_events").insert({
        organization_id: params.organizationId,
        business_unit_id: params.businessUnitId,
        message_id: msg.id,
        prospect_id: msg.prospect_id,
        event_type: "cancelled",
        actor_id: params.actorId,
        occurred_at: nowIso,
      });
      processedCount += 1;
    }
  }

  return { ok: true, processedCount, skippedIds };
}
