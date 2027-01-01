import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { computeOutreachContentHash } from "../outreach/approval-service";
import { checkCommunicationEligibility } from "../outreach/compliance-service";
import {
  dispatchApprovedOutreachMessage,
  saveOutreachDraft,
} from "../outreach/outreach-service";
import type { OutreachChannel, VoiceScript } from "../outreach/types";
import { generateAiFollowUpDraft } from "./ai-generator";
import { createFollowUpNotification } from "./notifications-service";
import { stopSequencesForProspect } from "./reply-service";
import type { FollowUpApproach } from "./types";

export interface SchedulerRunSummary {
  workerId: string;
  markedDueCount: number;
  markedOverdueCount: number;
  claimedCount: number;
  dispatchedCount: number;
  approvalBlockedCount: number;
  complianceBlockedCount: number;
  failedCount: number;
  retriedScheduledCount: number;
  completedSequencesCount: number;
}

export async function runFollowUpScheduler(params: {
  supabase: SupabaseClient;
  organizationId?: string;
  businessUnitId?: string;
  workerId?: string;
  batchLimit?: number;
  now?: Date;
}): Promise<SchedulerRunSummary> {
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const overdueCutoffIso = new Date(now.getTime() - 2 * 3_600_000).toISOString();
  const staleLockCutoffIso = new Date(now.getTime() - 10 * 60_000).toISOString();
  const workerId = params.workerId ?? `worker-${randomUUID().slice(0, 8)}`;
  const batchLimit = Math.min(Math.max(params.batchLimit ?? 25, 1), 100);

  let markedDueCount = 0;
  let markedOverdueCount = 0;
  let claimedCount = 0;
  let dispatchedCount = 0;
  let approvalBlockedCount = 0;
  let complianceBlockedCount = 0;
  let failedCount = 0;
  let retriedScheduledCount = 0;
  let completedSequencesCount = 0;

  // 1. Transition pending -> due and due -> overdue for visibility & notifications
  let pendingQuery = params.supabase
    .from("follow_up_tasks")
    .select("id, organization_id, business_unit_id, prospect_id, assigned_salesperson, title, scheduled_at")
    .eq("status", "pending")
    .lte("scheduled_at", nowIso)
    .limit(100);
  if (params.organizationId) {
    pendingQuery = pendingQuery.eq("organization_id", params.organizationId);
  }
  if (params.businessUnitId) {
    pendingQuery = pendingQuery.eq("business_unit_id", params.businessUnitId);
  }
  const { data: newlyDue } = await pendingQuery;

  for (const t of (newlyDue ?? []) as Array<{
    id: string;
    organization_id: string;
    business_unit_id: string;
    prospect_id: string;
    assigned_salesperson: string | null;
    title: string;
    scheduled_at: string;
  }>) {
    const isOverdue = t.scheduled_at <= overdueCutoffIso;
    await params.supabase
      .from("follow_up_tasks")
      .update({ status: isOverdue ? "overdue" : "due" })
      .eq("id", t.id)
      .eq("status", "pending");

    if (isOverdue) markedOverdueCount += 1;
    else markedDueCount += 1;

    await createFollowUpNotification(params.supabase, {
      organizationId: t.organization_id,
      businessUnitId: t.business_unit_id,
      recipientUserId: t.assigned_salesperson,
      prospectId: t.prospect_id,
      taskId: t.id,
      notificationType: isOverdue ? "overdue" : "due_today",
      severity: isOverdue ? "warning" : "info",
      title: isOverdue ? `Overdue follow-up: ${t.title}` : `Follow-up due: ${t.title}`,
      dedupeKey: `due:${t.id}:${isOverdue ? "overdue" : "due"}`,
    });
  }

  // Also promote due -> overdue if past cutoff
  let dueToOverdueQuery = params.supabase
    .from("follow_up_tasks")
    .select("id, organization_id, business_unit_id, prospect_id, assigned_salesperson, title")
    .eq("status", "due")
    .lte("scheduled_at", overdueCutoffIso)
    .limit(100);
  if (params.organizationId) {
    dueToOverdueQuery = dueToOverdueQuery.eq("organization_id", params.organizationId);
  }
  const { data: newlyOverdue } = await dueToOverdueQuery;
  for (const t of (newlyOverdue ?? []) as Array<{
    id: string;
    organization_id: string;
    business_unit_id: string;
    prospect_id: string;
    assigned_salesperson: string | null;
    title: string;
  }>) {
    await params.supabase
      .from("follow_up_tasks")
      .update({ status: "overdue" })
      .eq("id", t.id)
      .eq("status", "due");
    markedOverdueCount += 1;
    await createFollowUpNotification(params.supabase, {
      organizationId: t.organization_id,
      businessUnitId: t.business_unit_id,
      recipientUserId: t.assigned_salesperson,
      prospectId: t.prospect_id,
      taskId: t.id,
      notificationType: "overdue",
      severity: "warning",
      title: `Overdue follow-up: ${t.title}`,
      dedupeKey: `due:${t.id}:overdue`,
    });
  }

  // 2. Fetch candidate tasks eligible for scheduler processing (approved/scheduled/failed-retryable or due/overdue needing draft prep)
  let candidatesQuery = params.supabase
    .from("follow_up_tasks")
    .select(
      "id, organization_id, business_unit_id, prospect_id, contact_id, assigned_salesperson, sequence_id, enrollment_id, channel, approach, objective, title, status, approval_status, scheduled_at, generated_subject, generated_draft, voice_script, outreach_message_id, retry_count, max_retries, next_retry_at, locked_at, worker_lock_id, created_by",
    )
    .in("status", ["due", "overdue", "approved", "scheduled", "failed"])
    .lte("scheduled_at", nowIso)
    .limit(batchLimit);

  if (params.organizationId) {
    candidatesQuery = candidatesQuery.eq("organization_id", params.organizationId);
  }
  if (params.businessUnitId) {
    candidatesQuery = candidatesQuery.eq("business_unit_id", params.businessUnitId);
  }

  const { data: candidates } = await candidatesQuery;

  for (const task of (candidates ?? []) as Array<{
    id: string;
    organization_id: string;
    business_unit_id: string;
    prospect_id: string;
    contact_id: string | null;
    assigned_salesperson: string | null;
    sequence_id: string | null;
    enrollment_id: string | null;
    channel: OutreachChannel;
    approach: FollowUpApproach;
    objective: string | null;
    title: string;
    status: string;
    approval_status: string;
    scheduled_at: string;
    generated_subject: string | null;
    generated_draft: string | null;
    voice_script: VoiceScript | null;
    outreach_message_id: string | null;
    retry_count: number;
    max_retries: number;
    next_retry_at: string | null;
    locked_at: string | null;
    worker_lock_id: string | null;
    created_by: string | null;
  }>) {
    // Skip locked tasks unless lock is stale
    if (task.locked_at && task.locked_at > staleLockCutoffIso) {
      continue;
    }

    // For failed tasks, honor retry_count & next_retry_at
    if (task.status === "failed") {
      if (task.retry_count >= task.max_retries) continue;
      if (task.next_retry_at && task.next_retry_at > nowIso) continue;
    }

    // Atomic optimistic lock claim
    let claimQuery = params.supabase
      .from("follow_up_tasks")
      .update({ worker_lock_id: workerId, locked_at: nowIso })
      .eq("id", task.id)
      .eq("status", task.status);
    if (!task.locked_at) {
      claimQuery = claimQuery.is("locked_at", null);
    } else {
      claimQuery = claimQuery.eq("locked_at", task.locked_at);
    }

    const { data: claimed } = await claimQuery.select("id").maybeSingle();
    if (!claimed) continue;
    claimedCount += 1;

    try {
      // Check prospect conversion / opt-out stop conditions before doing anything
      const { data: prospect } = await params.supabase
        .from("prospects")
        .select("id, qualification_status, archived_at, business_name")
        .eq("id", task.prospect_id)
        .eq("organization_id", task.organization_id)
        .maybeSingle();

      if (!prospect || prospect.archived_at || prospect.qualification_status === "converted") {
        await stopSequencesForProspect({
          supabase: params.supabase,
          organizationId: task.organization_id,
          businessUnitId: task.business_unit_id,
          prospectId: task.prospect_id,
          reason: prospect?.qualification_status === "converted" ? "stopped_converted" : "cancelled",
          note: "Prospect converted or archived; follow-up stopped.",
          onlyIfStopCondition:
            prospect?.qualification_status === "converted" ? "stopOnConversion" : undefined,
        });
        await params.supabase
          .from("follow_up_tasks")
          .update({
            status: "cancelled",
            worker_lock_id: null,
            locked_at: null,
          })
          .eq("id", task.id);
        continue;
      }

      // Check compliance & opt-out status
      const eligibility = await checkCommunicationEligibility({
        supabase: params.supabase,
        organizationId: task.organization_id,
        businessUnitId: task.business_unit_id,
        prospectId: task.prospect_id,
        contactId: task.contact_id,
        channel: task.channel,
        now,
      });

      if (!eligibility.eligible) {
        complianceBlockedCount += 1;
        const isOptOut = eligibility.reasons.some((r) =>
          /opted out|suppression|denied|withdrawn/i.test(r),
        );
        if (isOptOut) {
          await stopSequencesForProspect({
            supabase: params.supabase,
            organizationId: task.organization_id,
            businessUnitId: task.business_unit_id,
            prospectId: task.prospect_id,
            reason: "stopped_opt_out",
            note: eligibility.reasons.join("; "),
          });
        }
        await params.supabase
          .from("follow_up_tasks")
          .update({
            status: isOptOut ? "cancelled" : task.status,
            failure_reason: eligibility.reasons.join("; "),
            worker_lock_id: null,
            locked_at: null,
          })
          .eq("id", task.id);

        await params.supabase.from("follow_up_execution_logs").insert({
          organization_id: task.organization_id,
          business_unit_id: task.business_unit_id,
          task_id: task.id,
          enrollment_id: task.enrollment_id,
          attempt_number: task.retry_count + 1,
          action: "compliance_blocked",
          status: "blocked",
          worker_id: workerId,
          error_message: eligibility.reasons.join("; "),
        });
        continue;
      }

      // Mandatory human approval gate: NEVER dispatch unapproved messages!
      if (task.approval_status !== "approved" || !task.outreach_message_id) {
        approvalBlockedCount += 1;

        let subject = task.generated_subject;
        let draft = task.generated_draft;
        let voiceScript = task.voice_script;
        let outreachMessageId = task.outreach_message_id;

        if (!draft) {
          const { data: bu } = await params.supabase
            .from("business_units")
            .select("id, name, slug, industry, description")
            .eq("id", task.business_unit_id)
            .maybeSingle();

          if (bu) {
            const gen = await generateAiFollowUpDraft({
              supabase: params.supabase,
              organizationId: task.organization_id,
              businessUnit: bu,
              userId: task.assigned_salesperson || task.created_by || "",
              prospectId: task.prospect_id,
              contactId: task.contact_id,
              channel: task.channel,
              approach: task.approach,
              objective: task.objective || task.title,
              tone: "consultative",
              mode: "generate",
            });
            if (gen.ok) {
              subject = gen.subject;
              draft = gen.body;
              voiceScript = gen.voiceScript as VoiceScript | null;
            }
          }
        }

        if (draft && !outreachMessageId) {
          const saved = await saveOutreachDraft({
            supabase: params.supabase,
            organizationId: task.organization_id,
            businessUnitId: task.business_unit_id,
            userId: task.assigned_salesperson || task.created_by || "",
            prospectId: task.prospect_id,
            contactId: task.contact_id,
            channel: task.channel,
            subject,
            body: draft,
            tone: "consultative",
            voiceScript,
            nextFollowUpAt: task.scheduled_at,
          });
          if (saved.ok) {
            outreachMessageId = saved.messageId;
          }
        }

        await params.supabase
          .from("follow_up_tasks")
          .update({
            status: draft ? "pending_approval" : task.status,
            approval_status: draft ? "pending_approval" : task.approval_status,
            generated_subject: subject,
            generated_draft: draft,
            voice_script: voiceScript,
            outreach_message_id: outreachMessageId,
            worker_lock_id: null,
            locked_at: null,
          })
          .eq("id", task.id);

        await params.supabase.from("follow_up_execution_logs").insert({
          organization_id: task.organization_id,
          business_unit_id: task.business_unit_id,
          task_id: task.id,
          enrollment_id: task.enrollment_id,
          attempt_number: task.retry_count + 1,
          action: "approval_blocked",
          status: "blocked",
          worker_id: workerId,
          details: {
            reason: "Human approval required before outbound dispatch.",
            draftPrepared: Boolean(draft),
          },
        });

        await createFollowUpNotification(params.supabase, {
          organizationId: task.organization_id,
          businessUnitId: task.business_unit_id,
          recipientUserId: task.assigned_salesperson,
          prospectId: task.prospect_id,
          taskId: task.id,
          messageId: outreachMessageId,
          notificationType: "approval_required",
          severity: "info",
          title: `Approval needed: ${task.title}`,
          body: draft
            ? "A follow-up draft is ready for human review and approval."
            : "Follow-up is due; draft a message and obtain approval before sending.",
          dedupeKey: `approval:${task.id}`,
        });
        continue;
      }

      // Verify linked outreach message approval integrity before dispatching
      const { data: linkedMsg } = await params.supabase
        .from("outreach_messages")
        .select("id, status, approved_by, approved_content_hash, channel, subject, body, voice_script")
        .eq("id", task.outreach_message_id)
        .eq("organization_id", task.organization_id)
        .maybeSingle();

      const expectedHash = linkedMsg
        ? computeOutreachContentHash({
            channel: linkedMsg.channel as OutreachChannel,
            subject: linkedMsg.subject,
            body: linkedMsg.body,
            voiceScript: linkedMsg.voice_script as VoiceScript | null,
          })
        : null;

      if (
        !linkedMsg ||
        !["approved", "scheduled"].includes(linkedMsg.status) ||
        !linkedMsg.approved_by ||
        linkedMsg.approved_content_hash !== expectedHash
      ) {
        approvalBlockedCount += 1;
        await params.supabase
          .from("follow_up_tasks")
          .update({
            status: "pending_approval",
            approval_status: "draft",
            failure_reason: "Linked message approval was missing or invalidated by edit.",
            worker_lock_id: null,
            locked_at: null,
          })
          .eq("id", task.id);
        continue;
      }

      // Dispatch via Step 14 idempotent outreach sender
      await params.supabase
        .from("follow_up_tasks")
        .update({ status: "sending" })
        .eq("id", task.id);

      const dispatchRes = await dispatchApprovedOutreachMessage({
        supabase: params.supabase,
        organizationId: task.organization_id,
        businessUnitId: task.business_unit_id,
        actorId: linkedMsg.approved_by,
        actorRole: "manager", // Verified approved_by user already passed role gate
        messageId: linkedMsg.id,
      });

      if (!dispatchRes.ok) {
        const nextRetryCount = task.retry_count + 1;
        const canRetry =
          dispatchRes.statusCode >= 500 && nextRetryCount < task.max_retries;
        const nextRetryAt = canRetry
          ? new Date(
              now.getTime() + 15 * 60_000 * Math.pow(2, task.retry_count),
            ).toISOString()
          : null;

        if (canRetry) retriedScheduledCount += 1;
        else failedCount += 1;

        await params.supabase
          .from("follow_up_tasks")
          .update({
            status: "failed",
            retry_count: nextRetryCount,
            next_retry_at: nextRetryAt,
            failure_reason: dispatchRes.error,
            worker_lock_id: null,
            locked_at: null,
          })
          .eq("id", task.id);

        await params.supabase.from("follow_up_execution_logs").insert({
          organization_id: task.organization_id,
          business_unit_id: task.business_unit_id,
          task_id: task.id,
          enrollment_id: task.enrollment_id,
          attempt_number: nextRetryCount,
          action: canRetry ? "retried" : "failed",
          status: "failed",
          worker_id: workerId,
          error_message: dispatchRes.error,
          details: { nextRetryAt },
        });

        await createFollowUpNotification(params.supabase, {
          organizationId: task.organization_id,
          businessUnitId: task.business_unit_id,
          recipientUserId: task.assigned_salesperson,
          prospectId: task.prospect_id,
          taskId: task.id,
          messageId: linkedMsg.id,
          notificationType: "follow_up_failed",
          severity: "urgent",
          title: `Follow-up send failed: ${task.title}`,
          body: dispatchRes.error,
          dedupeKey: `fail:${task.id}:${nextRetryCount}`,
        });
        continue;
      }

      dispatchedCount += 1;
      await params.supabase
        .from("follow_up_tasks")
        .update({
          status: "completed",
          outcome: "sent",
          completed_at: nowIso,
          failure_reason: null,
          worker_lock_id: null,
          locked_at: null,
        })
        .eq("id", task.id);

      await params.supabase.from("follow_up_execution_logs").insert({
        organization_id: task.organization_id,
        business_unit_id: task.business_unit_id,
        task_id: task.id,
        enrollment_id: task.enrollment_id,
        attempt_number: task.retry_count + 1,
        action: "sent",
        status: "success",
        worker_id: workerId,
        details: {
          provider: dispatchRes.provider,
          providerMessageId: dispatchRes.providerMessageId ?? null,
        },
      });

      // Check if enrollment has any remaining open tasks; if none, mark completed!
      if (task.enrollment_id) {
        const { count: remaining } = await params.supabase
          .from("follow_up_tasks")
          .select("id", { count: "exact", head: true })
          .eq("enrollment_id", task.enrollment_id)
          .in("status", [
            "pending",
            "due",
            "overdue",
            "draft",
            "pending_approval",
            "approved",
            "scheduled",
            "sending",
            "paused",
          ]);
        if ((remaining ?? 0) === 0) {
          await params.supabase
            .from("follow_up_enrollments")
            .update({ status: "completed", completed_at: nowIso })
            .eq("id", task.enrollment_id)
            .eq("status", "active");
          completedSequencesCount += 1;

          await createFollowUpNotification(params.supabase, {
            organizationId: task.organization_id,
            businessUnitId: task.business_unit_id,
            recipientUserId: task.assigned_salesperson,
            prospectId: task.prospect_id,
            enrollmentId: task.enrollment_id,
            notificationType: "sequence_completed",
            severity: "info",
            title: `Follow-up sequence completed for ${prospect.business_name}`,
            dedupeKey: `seq_done:${task.enrollment_id}`,
          });
        }
      }
    } catch (err) {
      failedCount += 1;
      await params.supabase
        .from("follow_up_tasks")
        .update({
          status: "failed",
          retry_count: task.retry_count + 1,
          failure_reason:
            err instanceof Error ? err.message : "Scheduler execution error.",
          worker_lock_id: null,
          locked_at: null,
        })
        .eq("id", task.id);
    }
  }

  return {
    workerId,
    markedDueCount,
    markedOverdueCount,
    claimedCount,
    dispatchedCount,
    approvalBlockedCount,
    complianceBlockedCount,
    failedCount,
    retriedScheduledCount,
    completedSequencesCount,
  };
}
