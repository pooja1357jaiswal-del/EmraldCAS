"use client";

import { useActionState, useState } from "react";
import {
  createFollowUpSequenceAction,
  enrollProspectInSequenceAction,
  pauseResumeEnrollmentAction,
  seedStarterSequenceAction,
  type FollowUpActionState,
} from "@/app/(dashboard)/follow-up-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type {
  FollowUpEnrollmentRow,
  FollowUpProspectOption,
  FollowUpSequenceRow,
} from "./types";

const DEFAULT_CUSTOM_STEPS = [
  {
    stepOrder: 1,
    dayOffset: 0,
    delayHours: 0,
    title: "Day 0 — Initial outreach",
    objective: "Open conversation",
    channel: "whatsapp",
    approach: "friendly",
    requiresApproval: true,
  },
  {
    stepOrder: 2,
    dayOffset: 1,
    delayHours: 0,
    title: "Day 1 — First check-in",
    objective: "Follow up on initial message",
    channel: "whatsapp",
    approach: "consultative",
    requiresApproval: true,
  },
  {
    stepOrder: 3,
    dayOffset: 3,
    delayHours: 0,
    title: "Day 3 — Value follow-up",
    objective: "Share business-specific value",
    channel: "email",
    approach: "value_focused",
    requiresApproval: true,
  },
  {
    stepOrder: 4,
    dayOffset: 7,
    delayHours: 0,
    title: "Day 7 — Meeting ask",
    objective: "Invite to discovery call",
    channel: "email",
    approach: "meeting_focused",
    requiresApproval: true,
  },
];

export function FollowUpSequencesPanel({
  activeBusinessUnitName,
  sequences,
  enrollments,
  prospects,
  members,
}: {
  activeBusinessUnitName: string;
  sequences: FollowUpSequenceRow[];
  enrollments: FollowUpEnrollmentRow[];
  prospects: FollowUpProspectOption[];
  members: Array<{ user_id: string; role: string }>;
}) {
  const [stepsJson, setStepsJson] = useState(() =>
    JSON.stringify(DEFAULT_CUSTOM_STEPS, null, 2),
  );
  const [seedMsg, setSeedMsg] = useState("");
  const [seeding, setSeeding] = useState(false);
  const [enrollActionMsg, setEnrollActionMsg] = useState("");

  const [seqState, seqAction, creatingSeq] = useActionState<
    FollowUpActionState,
    FormData
  >(createFollowUpSequenceAction, {});
  const [enrollState, enrollAction, enrolling] = useActionState<
    FollowUpActionState,
    FormData
  >(enrollProspectInSequenceAction, {});

  const prospectMap = new Map(prospects.map((p) => [p.id, p]));
  const seqMap = new Map(sequences.map((s) => [s.id, s]));

  async function handleSeedStarter() {
    setSeeding(true);
    setSeedMsg("");
    const res = await seedStarterSequenceAction();
    setSeedMsg(res.success ?? res.error ?? "");
    setSeeding(false);
  }

  async function handleEnrollmentAction(
    enrollmentId: string,
    action: "pause" | "resume" | "cancel",
  ) {
    const res = await pauseResumeEnrollmentAction({ enrollmentId, action });
    setEnrollActionMsg(res.success ?? res.error ?? "");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">
            Smart Follow-Up Sequences ({activeBusinessUnitName})
          </h2>
          <p className="text-xs text-muted-foreground">
            Multi-step business-day cadences with automatic compliance gating and reply stop conditions.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={seeding}
          onClick={handleSeedStarter}
        >
          {seeding ? "Loading..." : `Load ${activeBusinessUnitName} 10-Day Starter Sequence`}
        </Button>
      </div>

      {seedMsg ? <p role="status" className="text-xs">{seedMsg}</p> : null}

      <div className="grid gap-5 lg:grid-cols-[1fr_420px]">
        <div className="space-y-4">
          {sequences.length === 0 ? (
            <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
              No sequences configured yet. Load the starter cadence or create a custom sequence.
            </div>
          ) : (
            sequences.map((seq) => (
              <article key={seq.id} className="space-y-2.5 rounded-lg border bg-card/85 p-4 backdrop-blur-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline">{seq.channel}</Badge>
                      <Badge variant={seq.is_active ? "secondary" : "outline"}>
                        {seq.is_active ? "Active" : "Inactive"}
                      </Badge>
                      <Badge variant="outline">{seq.approval_policy}</Badge>
                    </div>
                    <h3 className="mt-1.5 font-medium">{seq.name}</h3>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {seq.respect_business_days ? "Business days only" : "Calendar days"} ({seq.timezone})
                  </span>
                </div>
                {seq.target_audience ? (
                  <p className="text-xs text-muted-foreground">
                    Audience: {seq.target_audience}
                  </p>
                ) : null}
                {seq.steps.length > 0 ? (
                  <ol className="space-y-1 border-t pt-2 text-xs">
                    {seq.steps.map((st) => (
                      <li key={st.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <strong>Day {st.day_offset}:</strong> {st.title}
                        </span>
                        <span className="text-muted-foreground">
                          {st.channel} • {st.approach}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : null}
              </article>
            ))
          )}

          <section className="space-y-3 rounded-lg border bg-card/85 p-4">
            <h3 className="text-sm font-semibold">Active & Historical Enrollments</h3>
            {enrollActionMsg ? <p role="status" className="text-xs">{enrollActionMsg}</p> : null}
            {enrollments.length === 0 ? (
              <p className="text-xs text-muted-foreground">No prospects enrolled in sequences yet.</p>
            ) : (
              <div className="space-y-2">
                {enrollments.map((enr) => (
                  <div
                    key={enr.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-xs"
                  >
                    <div>
                      <p className="font-medium">
                        {prospectMap.get(enr.prospect_id)?.business_name ?? enr.prospect_id.slice(0, 8)}
                      </p>
                      <p className="text-muted-foreground">
                        {seqMap.get(enr.sequence_id)?.name ?? "Sequence"} •{" "}
                        <Badge variant="outline">{enr.status}</Badge>
                      </p>
                      {enr.stop_reason ? (
                        <p className="text-muted-foreground">Reason: {enr.stop_reason}</p>
                      ) : null}
                    </div>
                    <div className="flex gap-1.5">
                      {enr.status === "active" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleEnrollmentAction(enr.id, "pause")}
                        >
                          Pause
                        </Button>
                      ) : null}
                      {enr.status === "paused" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleEnrollmentAction(enr.id, "resume")}
                        >
                          Resume
                        </Button>
                      ) : null}
                      {["active", "paused"].includes(enr.status) ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-destructive"
                          onClick={() => handleEnrollmentAction(enr.id, "cancel")}
                        >
                          Stop
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="space-y-5">
          <form action={enrollAction} className="space-y-3 rounded-lg border bg-card/85 p-4">
            <h3 className="text-sm font-semibold">Enroll Eligible Prospect</h3>
            <p className="text-xs text-muted-foreground">
              Checks communication consent, opt-out, suppression, and prevents duplicate active enrollment.
            </p>
            <div className="space-y-1">
              <Label htmlFor="enr-seq">Sequence</Label>
              <select
                id="enr-seq"
                name="sequenceId"
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                required
              >
                <option value="">Select sequence...</option>
                {sequences.filter((s) => s.is_active).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="enr-pros">Prospect</Label>
              <select
                id="enr-pros"
                name="prospectId"
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                required
              >
                <option value="">Select prospect...</option>
                {prospects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.business_name} (Score {p.lead_score})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="enr-owner">Assigned salesperson</Label>
              <select
                id="enr-owner"
                name="assignedSalesperson"
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="">Current user</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.user_id.slice(0, 8)} ({m.role})
                  </option>
                ))}
              </select>
            </div>
            {enrollState.error ? <p role="alert" className="text-xs text-destructive">{enrollState.error}</p> : null}
            {enrollState.success ? <p role="status" className="text-xs">{enrollState.success}</p> : null}
            <Button type="submit" disabled={enrolling} className="w-full">
              {enrolling ? "Enrolling..." : "Enroll prospect"}
            </Button>
          </form>

          <form action={seqAction} className="space-y-3 rounded-lg border bg-card/85 p-4">
            <h3 className="text-sm font-semibold">Create Custom Sequence</h3>
            <div className="space-y-1">
              <Label htmlFor="seq-name">Sequence name</Label>
              <Input id="seq-name" name="name" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="seq-aud">Target audience</Label>
              <Input id="seq-aud" name="targetAudience" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="seq-ch">Channel</Label>
                <select
                  id="seq-ch"
                  name="channel"
                  defaultValue="multi"
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                >
                  <option value="multi">Multi-channel</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="email">Email</option>
                  <option value="linkedin">LinkedIn</option>
                  <option value="instagram">Instagram</option>
                  <option value="voice">Voice</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="seq-pol">Approval policy</Label>
                <select
                  id="seq-pol"
                  name="approvalPolicy"
                  defaultValue="approve_every_message"
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                >
                  <option value="approve_every_message">Approve every message</option>
                  <option value="approve_each_step">Approve each step</option>
                  <option value="approve_campaign_batch">Approve campaign batch</option>
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="respectBusinessDays" defaultChecked />
              Schedule on business days only (skip weekends & holidays)
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="stopOnReply" defaultChecked />
              Stop sequence automatically on prospect reply
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="stopOnOptOut" defaultChecked />
              Stop immediately on opt-out / suppression
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="stopOnConversion" defaultChecked />
              Stop when prospect converts
            </label>
            <div className="space-y-1">
              <Label htmlFor="seq-steps">Sequence steps (JSON)</Label>
              <Textarea
                id="seq-steps"
                name="stepsJson"
                value={stepsJson}
                onChange={(e) => setStepsJson(e.target.value)}
                className="min-h-40 font-mono text-[11px]"
              />
            </div>
            {seqState.error ? <p role="alert" className="text-xs text-destructive">{seqState.error}</p> : null}
            {seqState.success ? <p role="status" className="text-xs">{seqState.success}</p> : null}
            <Button type="submit" disabled={creatingSeq} className="w-full">
              {creatingSeq ? "Saving..." : "Create sequence"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
