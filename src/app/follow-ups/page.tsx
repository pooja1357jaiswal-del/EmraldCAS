import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { getKnowledgeAIConfigStatus } from "@/lib/knowledge/ai-provider";
import { FollowUpWorkspace } from "@/features/follow-ups/follow-up-workspace";
import type {
  FollowUpCampaignOption,
  FollowUpContactOption,
  FollowUpEnrollmentRow,
  FollowUpHolidayRow,
  FollowUpLogRow,
  FollowUpMessageItem,
  FollowUpNotificationRow,
  FollowUpProspectOption,
  FollowUpSequenceRow,
  FollowUpSequenceStepRow,
  FollowUpTaskRow,
} from "@/features/follow-ups/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function FollowUpsPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string; prospectId?: string }>;
}) {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) redirect("/business-units");

  const resolved = await searchParams;
  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;
  const supabase = await createSupabaseServerClient();

  const [
    tasksRes,
    sequencesRes,
    stepsRes,
    enrollmentsRes,
    logsRes,
    notificationsRes,
    holidaysRes,
    prospectsRes,
    contactsRes,
    campaignsRes,
    messagesRes,
    membersRes,
  ] = await Promise.all([
    supabase
      .from("follow_up_tasks")
      .select(
        "id, prospect_id, contact_id, assigned_salesperson, campaign_id, sequence_id, enrollment_id, related_message_id, outreach_message_id, title, description, objective, channel, approach, scheduled_at, timezone, priority, status, approval_status, generated_subject, generated_draft, voice_script, internal_notes, outcome, meeting_booked, retry_count, max_retries, failure_reason, completed_at, created_at",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("scheduled_at", { ascending: true })
      .limit(150),
    supabase
      .from("follow_up_sequences")
      .select(
        "id, name, description, target_audience, channel, approval_policy, respect_business_days, timezone, is_active",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false })
      .limit(40),
    supabase
      .from("follow_up_sequence_steps")
      .select(
        "id, sequence_id, step_order, day_offset, delay_hours, title, objective, channel, approach, requires_approval",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("step_order", { ascending: true }),
    supabase
      .from("follow_up_enrollments")
      .select(
        "id, sequence_id, prospect_id, assigned_salesperson, status, current_step_order, enrolled_at, stop_reason",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("enrolled_at", { ascending: false })
      .limit(80),
    supabase
      .from("follow_up_execution_logs")
      .select("id, task_id, action, status, worker_id, error_message, executed_at")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("executed_at", { ascending: false })
      .limit(80),
    supabase
      .from("follow_up_notifications")
      .select(
        "id, notification_type, title, body, severity, is_read, prospect_id, task_id, created_at",
      )
      .eq("organization_id", orgId)
      .or(
        `recipient_user_id.is.null,recipient_user_id.eq.${authorized.user.id}`,
      )
      .order("created_at", { ascending: false })
      .limit(40),
    supabase
      .from("follow_up_holidays")
      .select("id, holiday_date, name")
      .eq("organization_id", orgId)
      .order("holiday_date", { ascending: true }),
    supabase
      .from("prospects")
      .select("id, business_name, industry, lead_score, qualification_status, assigned_to")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .is("archived_at", null)
      .order("lead_score", { ascending: false })
      .limit(150),
    supabase
      .from("contacts")
      .select("id, prospect_id, full_name, designation")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .limit(200),
    supabase
      .from("outreach_campaigns")
      .select("id, name")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .limit(60),
    supabase
      .from("outreach_messages")
      .select(
        "id, prospect_id, channel, direction, status, subject, body, reply_text, reply_summary, reply_classification, reply_classified_by, replied_at, sent_at, created_at",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("organization_members")
      .select("user_id, role")
      .eq("organization_id", orgId)
      .eq("status", "active"),
  ]);

  const unavailable = [
    tasksRes.error,
    sequencesRes.error,
    enrollmentsRes.error,
  ].some(Boolean);

  const tasks = (tasksRes.data ?? []) as FollowUpTaskRow[];
  const steps = (stepsRes.data ?? []) as FollowUpSequenceStepRow[];
  const stepsBySeq = new Map<string, FollowUpSequenceStepRow[]>();
  for (const st of steps) {
    const arr = stepsBySeq.get(st.sequence_id) ?? [];
    arr.push(st);
    stepsBySeq.set(st.sequence_id, arr);
  }
  const sequences = (
    (sequencesRes.data ?? []) as Array<Omit<FollowUpSequenceRow, "steps">>
  ).map((s) => ({
    ...s,
    steps: stepsBySeq.get(s.id) ?? [],
  }));

  const messages = (messagesRes.data ?? []) as FollowUpMessageItem[];
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);

  const dueToday = tasks.filter(
    (t) =>
      ["pending", "due", "draft", "pending_approval", "approved", "scheduled"].includes(
        t.status,
      ) && t.scheduled_at.startsWith(todayStr),
  ).length;
  const overdue = tasks.filter(
    (t) =>
      t.status === "overdue" ||
      (["pending", "due"].includes(t.status) &&
        new Date(t.scheduled_at).getTime() < now.getTime()),
  ).length;
  const upcoming = tasks.filter(
    (t) =>
      ["pending", "scheduled", "approved"].includes(t.status) &&
      new Date(t.scheduled_at).getTime() > now.getTime(),
  ).length;
  const pendingApproval = tasks.filter(
    (t) => t.approval_status === "pending_approval" || t.status === "pending_approval",
  ).length;
  const completed = tasks.filter((t) => t.status === "completed").length;
  const failed = tasks.filter((t) => t.status === "failed").length;
  const closedDenominator = completed + failed;
  const completionRatePct =
    closedDenominator > 0 ? Math.round((completed / closedDenominator) * 100) : 0;
  const meetingsGenerated = tasks.filter((t) => t.meeting_booked).length;

  const sentProspectIds = new Set(
    messages
      .filter((m) => ["sent", "delivered"].includes(m.status) && !m.replied_at)
      .map((m) => m.prospect_id),
  );
  const interestedProspectIds = new Set(
    messages
      .filter((m) =>
        ["interested", "meeting_requested", "wants_pricing"].includes(
          m.reply_classification ?? "",
        ),
      )
      .map((m) => m.prospect_id),
  );

  const aiStatus = getKnowledgeAIConfigStatus();

  return (
    <AppShell>
      <FollowUpWorkspace
        initialSection={resolved.section}
        initialProspectId={resolved.prospectId}
        activeBusinessUnit={{
          id: context.activeUnit.id,
          name: context.activeUnit.name,
          slug: context.activeUnit.slug,
        }}
        unavailable={unavailable}
        canApprove={["owner", "admin", "manager"].includes(
          authorized.membership.role,
        )}
        aiConfigured={aiStatus.chatConfigured}
        cronConfigured={Boolean(
          process.env.CRON_SECRET?.trim() &&
            process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
        )}
        metrics={{
          dueToday: unavailable ? null : dueToday,
          overdue: unavailable ? null : overdue,
          upcoming: unavailable ? null : upcoming,
          pendingApproval: unavailable ? null : pendingApproval,
          completed: unavailable ? null : completed,
          failed: unavailable ? null : failed,
          awaitingResponse: unavailable ? null : sentProspectIds.size,
          interestedAction: unavailable ? null : interestedProspectIds.size,
          completionRatePct: unavailable ? null : completionRatePct,
          meetingsGenerated: unavailable ? null : meetingsGenerated,
        }}
        tasks={tasks}
        sequences={sequences}
        enrollments={(enrollmentsRes.data ?? []) as FollowUpEnrollmentRow[]}
        logs={(logsRes.data ?? []) as FollowUpLogRow[]}
        notifications={(notificationsRes.data ?? []) as FollowUpNotificationRow[]}
        holidays={(holidaysRes.data ?? []) as FollowUpHolidayRow[]}
        prospects={(prospectsRes.data ?? []) as FollowUpProspectOption[]}
        contacts={(contactsRes.data ?? []) as FollowUpContactOption[]}
        campaigns={(campaignsRes.data ?? []) as FollowUpCampaignOption[]}
        messages={messages}
        members={membersRes.data ?? []}
      />
    </AppShell>
  );
}
