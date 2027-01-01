"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import {
  addHolidayAction,
  cancelFollowUpTaskAction,
  completeFollowUpManuallyAction,
  decideFollowUpApprovalAction,
  markNotificationReadAction,
  reassignFollowUpAction,
  recordManualReplyAction,
  rescheduleFollowUpAction,
  runSchedulerNowAction,
  saveFollowUpTaskAction,
  submitFollowUpForApprovalAction,
  type FollowUpActionState,
} from "@/app/(dashboard)/follow-up-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  FOLLOW_UP_APPROACHES,
  REPLY_CLASSIFICATIONS,
} from "@/lib/follow-ups/types";
import type { OutreachChannel, VoiceScript } from "@/lib/outreach/types";
import { FollowUpSequencesPanel } from "./follow-up-sequences-panel";
import type { FollowUpTaskRow, FollowUpWorkspaceProps } from "./types";

const SECTIONS = [
  { id: "dashboard", label: "Dashboard & Queue" },
  { id: "composer", label: "Create / AI Follow-up" },
  { id: "sequences", label: "Smart Sequences" },
  { id: "replies", label: "Replies & Conversations" },
  { id: "scheduler", label: "Scheduler & Notifications" },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

function normalizeSection(raw?: string): SectionId {
  const lower = (raw ?? "").toLowerCase();
  const match = SECTIONS.find((s) => s.id === lower);
  return match ? match.id : "dashboard";
}

export function FollowUpWorkspace(props: FollowUpWorkspaceProps) {
  const [section, setSection] = useState<SectionId>(() =>
    normalizeSection(props.initialSection),
  );
  const [editingTask, setEditingTask] = useState<FollowUpTaskRow | null>(null);

  // Dashboard filters
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [channelFilter, setChannelFilter] = useState("all");
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [campaignFilter, setCampaignFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("");
  const [minScoreFilter, setMinScoreFilter] = useState(0);

  const prospectMap = useMemo(
    () => new Map(props.prospects.map((p) => [p.id, p])),
    [props.prospects],
  );

  const filteredTasks = useMemo(() => {
    return props.tasks.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (channelFilter !== "all" && t.channel !== channelFilter) return false;
      if (assigneeFilter !== "all" && t.assigned_salesperson !== assigneeFilter)
        return false;
      if (campaignFilter !== "all" && t.campaign_id !== campaignFilter)
        return false;
      if (dateFilter && !t.scheduled_at.startsWith(dateFilter)) return false;
      const pScore = prospectMap.get(t.prospect_id)?.lead_score ?? 0;
      if (minScoreFilter > 0 && pScore < minScoreFilter) return false;
      return true;
    });
  }, [
    props.tasks,
    statusFilter,
    priorityFilter,
    channelFilter,
    assigneeFilter,
    campaignFilter,
    dateFilter,
    minScoreFilter,
    prospectMap,
  ]);

  function editTask(t: FollowUpTaskRow) {
    setEditingTask(t);
    setSection("composer");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            Follow-Up Automation & Smart Follow-Up Engine
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Approval-gated follow-up queues, reply-aware sequences, and business-day scheduling for{" "}
            <strong>{props.activeBusinessUnit.name}</strong>.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant={props.aiConfigured ? "secondary" : "outline"}>
            AI Drafts: {props.aiConfigured ? "Configured" : "Not configured"}
          </Badge>
          <Badge variant={props.cronConfigured ? "secondary" : "outline"}>
            Background Cron: {props.cronConfigured ? "CRON_SECRET set" : "Manual / Unconfigured"}
          </Badge>
        </div>
      </div>

      {props.unavailable ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
          Follow-up tables are unavailable until migration{" "}
          <code>20261226001400_follow_up_automation_schema.sql</code> is applied.
          No metrics are fabricated.
        </div>
      ) : null}

      <div className="flex flex-wrap gap-1 border-b">
        {SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`border-b-2 px-3 py-2 text-sm transition-colors ${
              section === item.id
                ? "border-foreground font-medium text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setSection(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {section === "dashboard" ? (
        <DashboardAndQueueSection
          props={props}
          filteredTasks={filteredTasks}
          prospectMap={prospectMap}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          priorityFilter={priorityFilter}
          setPriorityFilter={setPriorityFilter}
          channelFilter={channelFilter}
          setChannelFilter={setChannelFilter}
          assigneeFilter={assigneeFilter}
          setAssigneeFilter={setAssigneeFilter}
          campaignFilter={campaignFilter}
          setCampaignFilter={setCampaignFilter}
          dateFilter={dateFilter}
          setDateFilter={setDateFilter}
          minScoreFilter={minScoreFilter}
          setMinScoreFilter={setMinScoreFilter}
          onEdit={editTask}
        />
      ) : null}

      {section === "composer" ? (
        <FollowUpComposerPanel
          key={editingTask?.id ?? "new-fu"}
          props={props}
          editingTask={editingTask}
          onClearEdit={() => setEditingTask(null)}
        />
      ) : null}

      {section === "sequences" ? (
        <FollowUpSequencesPanel
          activeBusinessUnitName={props.activeBusinessUnit.name}
          sequences={props.sequences}
          enrollments={props.enrollments}
          prospects={props.prospects}
          members={props.members}
        />
      ) : null}

      {section === "replies" ? (
        <RepliesSection props={props} prospectMap={prospectMap} />
      ) : null}

      {section === "scheduler" ? (
        <SchedulerAndNotificationsSection props={props} />
      ) : null}
    </div>
  );
}

function DashboardAndQueueSection({
  props,
  filteredTasks,
  prospectMap,
  statusFilter,
  setStatusFilter,
  priorityFilter,
  setPriorityFilter,
  channelFilter,
  setChannelFilter,
  assigneeFilter,
  setAssigneeFilter,
  campaignFilter,
  setCampaignFilter,
  dateFilter,
  setDateFilter,
  minScoreFilter,
  setMinScoreFilter,
  onEdit,
}: {
  props: FollowUpWorkspaceProps;
  filteredTasks: FollowUpTaskRow[];
  prospectMap: Map<string, FollowUpWorkspaceProps["prospects"][number]>;
  statusFilter: string;
  setStatusFilter: (v: string) => void;
  priorityFilter: string;
  setPriorityFilter: (v: string) => void;
  channelFilter: string;
  setChannelFilter: (v: string) => void;
  assigneeFilter: string;
  setAssigneeFilter: (v: string) => void;
  campaignFilter: string;
  setCampaignFilter: (v: string) => void;
  dateFilter: string;
  setDateFilter: (v: string) => void;
  minScoreFilter: number;
  setMinScoreFilter: (v: number) => void;
  onEdit: (t: FollowUpTaskRow) => void;
}) {
  const [actionMsg, setActionMsg] = useState("");
  const [rescheduleDates, setRescheduleDates] = useState<Record<string, string>>({});

  const m = props.metrics;
  const metricCards = [
    ["Due Today", m.dueToday ?? "-"],
    ["Overdue", m.overdue ?? "-"],
    ["Upcoming", m.upcoming ?? "-"],
    ["Pending Approval", m.pendingApproval ?? "-"],
    ["Completed", m.completed ?? "-"],
    ["Failed", m.failed ?? "-"],
    ["Awaiting Response", m.awaitingResponse ?? "-"],
    ["Interested Prospects", m.interestedAction ?? "-"],
    [
      "Completion Rate",
      m.completionRatePct == null ? "-" : `${m.completionRatePct}%`,
    ],
    ["Meetings Generated", m.meetingsGenerated ?? "-"],
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {metricCards.map(([label, val]) => (
          <div
            key={String(label)}
            className="rounded-lg border bg-card/85 p-4 backdrop-blur-sm"
          >
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-1.5 text-2xl font-semibold">{val}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-3 rounded-lg border bg-card/85 p-4 sm:grid-cols-3 lg:grid-cols-7">
        <select
          aria-label="Filter status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-2 text-xs"
        >
          <option value="all">All statuses</option>
          <option value="pending">Pending</option>
          <option value="due">Due</option>
          <option value="overdue">Overdue</option>
          <option value="draft">Draft</option>
          <option value="pending_approval">Pending Approval</option>
          <option value="approved">Approved</option>
          <option value="scheduled">Scheduled</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
          <option value="paused">Paused</option>
          <option value="cancelled">Cancelled</option>
        </select>

        <select
          aria-label="Filter priority"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-2 text-xs"
        >
          <option value="all">All priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>

        <select
          aria-label="Filter channel"
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-2 text-xs"
        >
          <option value="all">All channels</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="email">Email</option>
          <option value="linkedin">LinkedIn</option>
          <option value="instagram">Instagram</option>
          <option value="voice">Voice</option>
        </select>

        <select
          aria-label="Filter assignee"
          value={assigneeFilter}
          onChange={(e) => setAssigneeFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-2 text-xs"
        >
          <option value="all">All salespeople</option>
          {props.members.map((mem) => (
            <option key={mem.user_id} value={mem.user_id}>
              {mem.user_id.slice(0, 8)} ({mem.role})
            </option>
          ))}
        </select>

        <select
          aria-label="Filter campaign"
          value={campaignFilter}
          onChange={(e) => setCampaignFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-2 text-xs"
        >
          <option value="all">All campaigns</option>
          {props.campaigns.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>

        <Input
          type="date"
          aria-label="Filter due date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="h-9 text-xs"
        />

        <Input
          type="number"
          min={0}
          max={100}
          aria-label="Minimum lead score"
          placeholder="Min score"
          value={minScoreFilter || ""}
          onChange={(e) => setMinScoreFilter(Number(e.target.value) || 0)}
          className="h-9 text-xs"
        />
      </div>

      {actionMsg ? <p role="status" className="text-xs">{actionMsg}</p> : null}

      <div className="space-y-3">
        {filteredTasks.length === 0 ? (
          <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
            No follow-up tasks match your active filters.
          </div>
        ) : (
          filteredTasks.map((task) => {
            const prospect = prospectMap.get(task.prospect_id);
            return (
              <article key={task.id} className="space-y-2.5 rounded-lg border bg-card/85 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={task.status === "overdue" || task.status === "failed" ? "destructive" : "outline"}>
                        {task.status}
                      </Badge>
                      <Badge variant="outline">{task.channel}</Badge>
                      <Badge variant="outline">{task.priority}</Badge>
                      <Badge variant={task.approval_status === "approved" ? "secondary" : "outline"}>
                        approval: {task.approval_status}
                      </Badge>
                      {task.meeting_booked ? (
                        <Badge variant="secondary">Meeting booked</Badge>
                      ) : null}
                    </div>
                    <h3 className="mt-1.5 font-medium">
                      {task.title} — {prospect?.business_name ?? "Prospect"} (Score{" "}
                      {prospect?.lead_score ?? 0})
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Scheduled: {new Date(task.scheduled_at).toLocaleString()} ({task.timezone})
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <Button type="button" size="sm" variant="outline" onClick={() => onEdit(task)}>
                      Edit / Draft
                    </Button>
                    {task.generated_draft && task.approval_status === "draft" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          const res = await submitFollowUpForApprovalAction(task.id);
                          setActionMsg(res.success ?? res.error ?? "");
                        }}
                      >
                        Submit Approval
                      </Button>
                    ) : null}
                    {props.canApprove &&
                    task.outreach_message_id &&
                    task.approval_status === "pending_approval" ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          onClick={async () => {
                            const res = await decideFollowUpApprovalAction({
                              taskId: task.id,
                              decision: "approve",
                            });
                            setActionMsg(res.success ?? res.error ?? "");
                          }}
                        >
                          Approve
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          onClick={async () => {
                            const res = await decideFollowUpApprovalAction({
                              taskId: task.id,
                              decision: "reject",
                              notes: "Needs revision",
                            });
                            setActionMsg(res.success ?? res.error ?? "");
                          }}
                        >
                          Reject
                        </Button>
                      </>
                    ) : null}
                    {!["completed", "cancelled"].includes(task.status) ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            const res = await completeFollowUpManuallyAction({
                              taskId: task.id,
                              meetingBooked: false,
                            });
                            setActionMsg(res.success ?? res.error ?? "");
                          }}
                        >
                          Complete
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            const res = await completeFollowUpManuallyAction({
                              taskId: task.id,
                              meetingBooked: true,
                              outcome: "meeting_booked",
                            });
                            setActionMsg(res.success ?? res.error ?? "");
                          }}
                        >
                          Mark Meeting Booked
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-destructive"
                          onClick={async () => {
                            if (!window.confirm("Cancel this follow-up task? Audit history will be preserved.")) {
                              return;
                            }
                            const res = await cancelFollowUpTaskAction(task.id);
                            setActionMsg(res.success ?? res.error ?? "");
                          }}
                        >
                          Cancel
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>

                {task.generated_draft ? (
                  <pre className="whitespace-pre-wrap rounded bg-muted/40 p-2.5 font-sans text-xs">
                    {task.generated_subject ? `Subject: ${task.generated_subject}\n\n` : ""}
                    {task.generated_draft}
                  </pre>
                ) : null}

                {task.failure_reason ? (
                  <p className="text-xs text-destructive">Note/Failure: {task.failure_reason}</p>
                ) : null}

                {!["completed", "cancelled"].includes(task.status) ? (
                  <div className="flex flex-wrap items-center gap-2 border-t pt-2 text-xs">
                    <Input
                      type="datetime-local"
                      aria-label={`Reschedule ${task.id}`}
                      value={rescheduleDates[task.id] ?? ""}
                      onChange={(e) =>
                        setRescheduleDates((prev) => ({
                          ...prev,
                          [task.id]: e.target.value,
                        }))
                      }
                      className="h-8 w-48 text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!rescheduleDates[task.id]}
                      onClick={async () => {
                        const res = await rescheduleFollowUpAction({
                          taskId: task.id,
                          scheduledAt: rescheduleDates[task.id],
                        });
                        setActionMsg(res.success ?? res.error ?? "");
                      }}
                    >
                      Reschedule
                    </Button>
                    <select
                      aria-label={`Reassign ${task.id}`}
                      defaultValue={task.assigned_salesperson ?? ""}
                      onChange={async (e) => {
                        const res = await reassignFollowUpAction({
                          taskId: task.id,
                          assigneeId: e.target.value,
                        });
                        setActionMsg(res.success ?? res.error ?? "");
                      }}
                      className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      <option value="">Unassigned</option>
                      {props.members.map((mem) => (
                        <option key={mem.user_id} value={mem.user_id}>
                          {mem.user_id.slice(0, 8)} ({mem.role})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}

function FollowUpComposerPanel({
  props,
  editingTask,
  onClearEdit,
}: {
  props: FollowUpWorkspaceProps;
  editingTask: FollowUpTaskRow | null;
  onClearEdit: () => void;
}) {
  const [prospectId, setProspectId] = useState(
    editingTask?.prospect_id ?? props.initialProspectId ?? props.prospects[0]?.id ?? "",
  );
  const [contactId, setContactId] = useState(editingTask?.contact_id ?? "");
  const [channel, setChannel] = useState<OutreachChannel>(
    editingTask?.channel ?? "whatsapp",
  );
  const [approach, setApproach] = useState(
    editingTask?.approach ?? "consultative",
  );
  const [objective, setObjective] = useState(editingTask?.objective ?? "");
  const [subject, setSubject] = useState(editingTask?.generated_subject ?? "");
  const [draft, setDraft] = useState(editingTask?.generated_draft ?? "");
  const [voiceScript, setVoiceScript] = useState<VoiceScript | null>(
    editingTask?.voice_script ?? null,
  );
  const [verifiedUsed, setVerifiedUsed] = useState<string[]>([]);
  const [hypotheses, setHypotheses] = useState<string[]>([]);
  const [genStatus, setGenStatus] = useState("");
  const [genLoading, setGenLoading] = useState(false);
  const [defaultScheduledAt, setDefaultScheduledAt] = useState(
    editingTask?.scheduled_at ? editingTask.scheduled_at.slice(0, 16) : "",
  );

  useEffect(() => {
    if (editingTask?.scheduled_at) return;
    const id = setTimeout(() => {
      setDefaultScheduledAt(
        new Date(Date.now() + 86_400_000).toISOString().slice(0, 16),
      );
    }, 0);
    return () => clearTimeout(id);
  }, [editingTask?.scheduled_at]);

  const [state, action, pending] = useActionState<FollowUpActionState, FormData>(
    saveFollowUpTaskAction,
    {},
  );

  const contacts = props.contacts.filter((c) => c.prospect_id === prospectId);

  async function runAi(
    mode: "generate" | "regenerate" | "shorten" | "expand" | "change_tone",
  ) {
    if (!prospectId) return;
    setGenLoading(true);
    setGenStatus("");
    try {
      const res = await fetch("/api/follow-ups/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prospectId,
          contactId: contactId || undefined,
          channel,
          approach,
          objective: objective || undefined,
          tone: approach,
          mode,
          existingSubject: subject || undefined,
          existingDraft: draft || undefined,
        }),
      });
      const data = await res.json().catch(() => ({ error: "Invalid AI response." }));
      if (!res.ok) {
        setGenStatus(data.error ?? "Follow-up generation failed.");
      } else {
        setSubject(data.subject ?? "");
        setDraft(data.body ?? "");
        setVoiceScript(data.voiceScript ?? null);
        setVerifiedUsed(data.verifiedContextUsed ?? []);
        setHypotheses(data.aiHypothesesOrSuggestions ?? []);
        setGenStatus(`Generated follow-up draft (${data.model}). Review before saving and submitting for approval.`);
      }
    } catch {
      setGenStatus("Network error while generating follow-up draft.");
    } finally {
      setGenLoading(false);
    }
  }

  return (
    <form action={action} className="space-y-4 rounded-lg border bg-card/85 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">
          {editingTask ? "Edit Follow-Up & Message Draft" : "Schedule Follow-Up & Generate AI Draft"}
        </h2>
        {editingTask ? (
          <Button type="button" size="sm" variant="ghost" onClick={onClearEdit}>
            New follow-up
          </Button>
        ) : null}
      </div>

      <input type="hidden" name="taskId" value={editingTask?.id ?? ""} />
      <input
        type="hidden"
        name="voiceScriptJson"
        value={voiceScript ? JSON.stringify(voiceScript) : ""}
      />

      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="fu-pros">Prospect</Label>
          <select
            id="fu-pros"
            name="prospectId"
            value={prospectId}
            onChange={(e) => {
              setProspectId(e.target.value);
              setContactId("");
            }}
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            required
          >
            <option value="">Select prospect...</option>
            {props.prospects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.business_name} (Score {p.lead_score})
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="fu-contact">Contact</Label>
          <select
            id="fu-contact"
            name="contactId"
            value={contactId}
            onChange={(e) => setContactId(e.target.value)}
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="">Primary prospect contact</option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name} {c.designation ? `(${c.designation})` : ""}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="fu-owner">Assigned salesperson</Label>
          <select
            id="fu-owner"
            name="assignedSalesperson"
            defaultValue={editingTask?.assigned_salesperson ?? ""}
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="">Current user</option>
            {props.members.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.user_id.slice(0, 8)} ({m.role})
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="fu-title">Follow-up title</Label>
          <Input
            id="fu-title"
            name="title"
            defaultValue={editingTask?.title ?? ""}
            placeholder="e.g., Day 3 ROI walkthrough follow-up"
            required
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="fu-sched">Scheduled date & time</Label>
          <Input
            id="fu-sched"
            name="scheduledAt"
            type="datetime-local"
            defaultValue={defaultScheduledAt}
            required
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="fu-prio">Priority</Label>
          <select
            id="fu-prio"
            name="priority"
            defaultValue={editingTask?.priority ?? "medium"}
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="fu-ch">Channel</Label>
          <select
            id="fu-ch"
            name="channel"
            value={channel}
            onChange={(e) => setChannel(e.target.value as OutreachChannel)}
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="whatsapp">WhatsApp</option>
            <option value="email">Email</option>
            <option value="linkedin">LinkedIn</option>
            <option value="instagram">Instagram</option>
            <option value="voice">Phone / Voice script</option>
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="fu-app">Message approach</Label>
          <select
            id="fu-app"
            name="approach"
            value={approach}
            onChange={(e) => setApproach(e.target.value)}
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            {FOLLOW_UP_APPROACHES.map((a) => (
              <option key={a.value} value={a.value}>{a.label}</option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="fu-tz">Timezone</Label>
          <Input
            id="fu-tz"
            name="timezone"
            defaultValue={editingTask?.timezone ?? "Asia/Kolkata"}
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="fu-obj">Follow-up objective</Label>
        <Input
          id="fu-obj"
          name="objective"
          value={objective}
          onChange={(e) => setObjective(e.target.value)}
          placeholder="Confirm interest in a 10-minute AI receptionist demo"
        />
      </div>

      <div className="flex flex-wrap gap-2 border-y py-3">
        <Button
          type="button"
          size="sm"
          disabled={genLoading || !props.aiConfigured || !prospectId}
          onClick={() => runAi("generate")}
        >
          {genLoading ? "Generating..." : "Generate AI follow-up"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={genLoading || !props.aiConfigured || !draft}
          onClick={() => runAi("regenerate")}
        >
          Regenerate
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={genLoading || !props.aiConfigured || !draft}
          onClick={() => runAi("shorten")}
        >
          Shorten
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={genLoading || !props.aiConfigured || !draft}
          onClick={() => runAi("expand")}
        >
          Expand
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={genLoading || !props.aiConfigured || !draft}
          onClick={() => runAi("change_tone")}
        >
          Apply approach
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!draft}
          onClick={async () => {
            await navigator.clipboard.writeText(
              subject ? `${subject}\n\n${draft}` : draft,
            );
            setGenStatus("Copied follow-up draft to clipboard.");
          }}
        >
          Copy
        </Button>
      </div>

      {channel === "email" ? (
        <div className="space-y-1">
          <Label htmlFor="fu-subj">Email subject</Label>
          <Input
            id="fu-subj"
            name="generatedSubject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
        </div>
      ) : (
        <input type="hidden" name="generatedSubject" value="" />
      )}

      <div className="space-y-1">
        <Label htmlFor="fu-draft">Generated / manual follow-up message draft</Label>
        <Textarea
          id="fu-draft"
          name="generatedDraft"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="min-h-40"
        />
      </div>

      <div className="space-y-1">
        <Label htmlFor="fu-notes">Internal notes</Label>
        <Textarea
          id="fu-notes"
          name="internalNotes"
          defaultValue={editingTask?.internal_notes ?? ""}
        />
      </div>

      {verifiedUsed.length > 0 || hypotheses.length > 0 ? (
        <div className="grid gap-3 rounded-md border p-3 text-xs md:grid-cols-2">
          <div>
            <p className="font-semibold">Verified Context Used</p>
            <ul className="mt-1 list-disc pl-4">
              {verifiedUsed.map((v, i) => <li key={i}>{v}</li>)}
            </ul>
          </div>
          <div>
            <p className="font-semibold">AI Suggestions / Hypotheses</p>
            <ul className="mt-1 list-disc pl-4">
              {hypotheses.map((h, i) => <li key={i}>{h}</li>)}
            </ul>
          </div>
        </div>
      ) : null}

      {genStatus ? <p role="status" className="text-xs text-muted-foreground">{genStatus}</p> : null}
      {state.error ? <p role="alert" className="text-xs text-destructive">{state.error}</p> : null}
      {state.success ? <p role="status" className="text-xs">{state.success}</p> : null}

      <Button type="submit" disabled={pending}>
        {pending ? "Saving..." : editingTask ? "Update follow-up" : "Save follow-up draft"}
      </Button>
    </form>
  );
}

function RepliesSection({
  props,
  prospectMap,
}: {
  props: FollowUpWorkspaceProps;
  prospectMap: Map<string, FollowUpWorkspaceProps["prospects"][number]>;
}) {
  const [state, action, pending] = useActionState<FollowUpActionState, FormData>(
    recordManualReplyAction,
    {},
  );

  const replies = props.messages.filter((m) => Boolean(m.replied_at));

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
      <div className="space-y-3">
        <div>
          <h2 className="text-base font-semibold">
            Genuine Prospect Replies & Classification
          </h2>
          <p className="text-xs text-muted-foreground">
            Delivery/open receipts never count as replies. Recording a genuine reply pauses active follow-up sequences automatically. LinkedIn/manual channels require recording replies here.
          </p>
        </div>

        {replies.length === 0 ? (
          <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
            No prospect replies recorded yet.
          </div>
        ) : (
          replies.map((r) => (
            <article key={r.id} className="space-y-1.5 rounded-lg border bg-card/85 p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline">{r.channel}</Badge>
                <Badge variant="secondary">
                  {r.reply_classification ?? "unclassified"}
                </Badge>
                <span className="font-medium">
                  {prospectMap.get(r.prospect_id)?.business_name ?? "Prospect"}
                </span>
              </div>
              <p className="text-sm">{r.reply_text ?? r.body}</p>
              {r.reply_summary ? (
                <p className="text-xs text-muted-foreground">
                  Summary ({r.reply_classified_by ?? "human"}): {r.reply_summary}
                </p>
              ) : null}
            </article>
          ))
        )}
      </div>

      <form action={action} className="space-y-3 rounded-lg border bg-card/85 p-4">
        <h3 className="text-sm font-semibold">Record Inbound Prospect Reply</h3>
        <div className="space-y-1">
          <Label htmlFor="rep-pros">Prospect</Label>
          <select
            id="rep-pros"
            name="prospectId"
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            required
          >
            <option value="">Select prospect...</option>
            {props.prospects.map((p) => (
              <option key={p.id} value={p.id}>{p.business_name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="rep-ch">Channel</Label>
          <select
            id="rep-ch"
            name="channel"
            defaultValue="whatsapp"
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="whatsapp">WhatsApp</option>
            <option value="email">Email</option>
            <option value="linkedin">LinkedIn</option>
            <option value="instagram">Instagram</option>
            <option value="voice">Voice / Phone call</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="rep-cls">Classification (optional; AI classifies if blank)</Label>
          <select
            id="rep-cls"
            name="classification"
            defaultValue=""
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="">Auto-classify with AI</option>
            {REPLY_CLASSIFICATIONS.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="rep-body">Prospect reply message</Label>
          <Textarea id="rep-body" name="replyText" className="min-h-28" required />
        </div>
        {state.error ? <p role="alert" className="text-xs text-destructive">{state.error}</p> : null}
        {state.success ? <p role="status" className="text-xs">{state.success}</p> : null}
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Processing reply..." : "Record reply & pause sequences"}
        </Button>
      </form>
    </div>
  );
}

function SchedulerAndNotificationsSection({
  props,
}: {
  props: FollowUpWorkspaceProps;
}) {
  const [running, setRunning] = useState(false);
  const [schedMsg, setSchedMsg] = useState("");
  const [holState, holAction, holPending] = useActionState<
    FollowUpActionState,
    FormData
  >(addHolidayAction, {});

  async function runScheduler() {
    setRunning(true);
    setSchedMsg("");
    const res = await runSchedulerNowAction();
    setSchedMsg(res.success ?? res.error ?? "");
    setRunning(false);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="space-y-4 rounded-lg border bg-card/85 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Smart Scheduler & Worker Status</h2>
            <p className="text-xs text-muted-foreground">
              Endpoint: <code>POST /api/follow-ups/scheduler</code> (authenticated via <code>CRON_SECRET</code>).
            </p>
          </div>
          {props.canApprove ? (
            <Button type="button" size="sm" disabled={running} onClick={runScheduler}>
              {running ? "Running..." : "Run scheduler pass now"}
            </Button>
          ) : null}
        </div>
        {schedMsg ? <p role="status" className="text-xs">{schedMsg}</p> : null}

        <div className="space-y-2 border-t pt-3">
          <h3 className="text-sm font-semibold">Execution Audit Logs</h3>
          {props.logs.length === 0 ? (
            <p className="text-xs text-muted-foreground">No execution attempts logged yet.</p>
          ) : (
            <div className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
              {props.logs.map((l) => (
                <div key={l.id} className="flex flex-wrap justify-between gap-2 border-b pb-1">
                  <span>
                    <Badge variant="outline" className="mr-1.5">{l.action}</Badge>
                    <Badge variant={l.status === "failed" ? "destructive" : "outline"} className="mr-1.5">
                      {l.status}
                    </Badge>
                    {l.error_message ?? l.worker_id ?? ""}
                  </span>
                  <time className="text-muted-foreground">
                    {new Date(l.executed_at).toLocaleString()}
                  </time>
                </div>
              ))}
            </div>
          )}
        </div>

        <form action={holAction} className="space-y-2 border-t pt-3">
          <h3 className="text-sm font-semibold">Business Holidays (Skipped by Scheduler)</h3>
          <div className="flex flex-wrap gap-2">
            <Input name="holidayDate" type="date" className="w-40" required />
            <Input name="name" placeholder="Holiday name" className="flex-1" required />
            <Button type="submit" size="sm" disabled={!props.canApprove || holPending}>
              Add
            </Button>
          </div>
          {holState.error ? <p role="alert" className="text-xs text-destructive">{holState.error}</p> : null}
          {holState.success ? <p role="status" className="text-xs">{holState.success}</p> : null}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {props.holidays.map((h) => (
              <Badge key={h.id} variant="outline">
                {h.holiday_date}: {h.name}
              </Badge>
            ))}
          </div>
        </form>
      </section>

      <section className="space-y-3 rounded-lg border bg-card/85 p-5">
        <h2 className="text-base font-semibold">Follow-Up Notification Centre</h2>
        {props.notifications.length === 0 ? (
          <p className="text-xs text-muted-foreground">No follow-up notifications yet.</p>
        ) : (
          <div className="max-h-96 space-y-2 overflow-y-auto">
            {props.notifications.map((n) => (
              <div
                key={n.id}
                className={`rounded-md border p-3 text-xs ${n.is_read ? "opacity-65" : "bg-muted/30"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Badge variant={n.severity === "urgent" ? "destructive" : "outline"}>
                      {n.notification_type}
                    </Badge>
                    <span className="font-medium">{n.title}</span>
                  </div>
                  {!n.is_read ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => markNotificationReadAction(n.id)}
                    >
                      Mark read
                    </Button>
                  ) : null}
                </div>
                {n.body ? <p className="mt-1 text-muted-foreground">{n.body}</p> : null}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
