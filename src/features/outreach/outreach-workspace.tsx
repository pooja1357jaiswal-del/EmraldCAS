"use client";

import { useActionState, useMemo, useState } from "react";
import {
  createOutreachCampaignAction,
  submitApprovalDecisionAction,
  updateComplianceSettingsAction,
  verifyChannelProviderAction,
  type OutreachActionState,
} from "@/app/(dashboard)/outreach-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { OutreachComposerPanel } from "./outreach-composer";
import type { OutreachMessageRow, OutreachWorkspaceProps } from "./types";

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "campaigns", label: "Campaigns" },
  { id: "composer", label: "Message Composer" },
  { id: "approvals", label: "Approval Queue" },
  { id: "sent", label: "Sent & Delivery" },
  { id: "templates", label: "Templates" },
  { id: "integrations", label: "Channel Integrations" },
  { id: "analytics", label: "Analytics" },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

function normalizeSection(raw?: string): SectionId {
  const lower = (raw ?? "").toLowerCase();
  const match = SECTIONS.find((s) => s.id === lower);
  return match ? match.id : "overview";
}

export function OutreachWorkspace(props: OutreachWorkspaceProps) {
  const [section, setSection] = useState<SectionId>(() =>
    normalizeSection(props.initialSection),
  );
  const [editingMessage, setEditingMessage] =
    useState<OutreachMessageRow | null>(null);

  // Shared overview & queue filters
  const [channelFilter, setChannelFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [campaignFilter, setCampaignFilter] = useState("all");
  const [prospectFilter, setProspectFilter] = useState("all");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("");

  const prospectMap = useMemo(
    () => new Map(props.prospects.map((p) => [p.id, p])),
    [props.prospects],
  );
  const campaignMap = useMemo(
    () => new Map(props.campaigns.map((c) => [c.id, c])),
    [props.campaigns],
  );

  const filteredMessages = useMemo(() => {
    return props.messages.filter((m) => {
      if (channelFilter !== "all" && m.channel !== channelFilter) return false;
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (campaignFilter !== "all" && m.campaign_id !== campaignFilter)
        return false;
      if (prospectFilter !== "all" && m.prospect_id !== prospectFilter)
        return false;
      if (ownerFilter !== "all" && m.assigned_salesperson !== ownerFilter)
        return false;
      if (dateFilter && !m.created_at.startsWith(dateFilter)) return false;
      return true;
    });
  }, [
    props.messages,
    channelFilter,
    statusFilter,
    campaignFilter,
    prospectFilter,
    ownerFilter,
    dateFilter,
  ]);

  function openInComposer(msg: OutreachMessageRow) {
    setEditingMessage(msg);
    setSection("composer");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            Personalized Outreach Management
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Approval-gated multi-channel outreach for{" "}
            <strong>{props.activeBusinessUnit.name}</strong>.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {props.providers.map((p) => (
            <Badge
              key={p.channel}
              variant={p.configured ? "secondary" : "outline"}
            >
              {p.channel}: {p.configured ? p.providerName : "manual/unconfigured"}
            </Badge>
          ))}
        </div>
      </div>

      {props.unavailable ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
          Outreach database tables are unavailable until migration{" "}
          <code>20261226001300_outreach_management_schema.sql</code> is applied.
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

      {section === "overview" ? (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {[
              ["Drafts", props.metrics.drafts ?? "-"],
              ["Pending Approval", props.metrics.pendingApproval ?? "-"],
              ["Approved", props.metrics.approved ?? "-"],
              ["Sent / Delivered", props.metrics.sent ?? "-"],
              ["Failed", props.metrics.failed ?? "-"],
              ["Replies Received", props.metrics.replied ?? "-"],
            ].map(([label, val]) => (
              <div key={String(label)} className="rounded-lg border bg-card p-4">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-1.5 text-2xl font-semibold">{val}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-3 lg:grid-cols-6">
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
              aria-label="Filter status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="pending_approval">Pending approval</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="scheduled">Scheduled</option>
              <option value="sent">Sent</option>
              <option value="delivered">Delivered</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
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
            <select
              aria-label="Filter prospect"
              value={prospectFilter}
              onChange={(e) => setProspectFilter(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="all">All prospects</option>
              {props.prospects.map((p) => (
                <option key={p.id} value={p.id}>{p.business_name}</option>
              ))}
            </select>
            <select
              aria-label="Filter salesperson"
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="all">All assignees</option>
              {props.members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.user_id.slice(0, 8)} ({m.role})
                </option>
              ))}
            </select>
            <Input
              type="date"
              aria-label="Filter date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[780px] text-sm">
              <thead className="border-b bg-muted/40">
                <tr>
                  <th className="px-4 py-3 text-left">Prospect</th>
                  <th className="px-4 py-3 text-left">Channel</th>
                  <th className="px-4 py-3 text-left">Campaign</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-left">Preview</th>
                  <th className="px-4 py-3 text-left">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredMessages.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                      No outreach messages match the active filters.
                    </td>
                  </tr>
                ) : (
                  filteredMessages.map((m) => (
                    <tr key={m.id} className="border-b last:border-0">
                      <td className="px-4 py-3 font-medium">
                        {prospectMap.get(m.prospect_id)?.business_name ??
                          m.prospect_id.slice(0, 8)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline">{m.channel}</Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {m.campaign_id
                          ? campaignMap.get(m.campaign_id)?.name ?? "-"
                          : "1:1"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            m.status === "approved" || m.status === "delivered"
                              ? "secondary"
                              : m.status === "failed" || m.status === "rejected"
                                ? "destructive"
                                : "outline"
                          }
                        >
                          {m.status}
                        </Badge>
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-xs text-muted-foreground">
                        {m.subject ? `${m.subject} — ` : ""}
                        {m.body}
                      </td>
                      <td className="px-4 py-3">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openInComposer(m)}
                        >
                          Open
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {section === "campaigns" ? (
        <CampaignsSection
          campaigns={props.campaigns}
          prospects={props.prospects}
          templates={props.templates}
          members={props.members}
          activeBusinessUnitName={props.activeBusinessUnit.name}
        />
      ) : null}

      {section === "composer" ? (
        <OutreachComposerPanel
          key={editingMessage?.id ?? "new-composer"}
          prospects={props.prospects}
          contacts={props.contacts}
          campaigns={props.campaigns}
          templates={props.templates}
          preferences={props.preferences}
          aiConfigured={props.aiConfigured}
          initialProspectId={props.initialProspectId}
          editingMessage={editingMessage}
          onClearEdit={() => setEditingMessage(null)}
        />
      ) : null}

      {section === "approvals" ? (
        <ApprovalQueueSection
          messages={props.messages}
          prospectMap={prospectMap}
          canApprove={props.canApprove}
          onEdit={openInComposer}
        />
      ) : null}

      {section === "sent" ? (
        <SentAndDeliverySection
          messages={props.messages}
          events={props.events}
          prospectMap={prospectMap}
          canSend={props.canSend}
        />
      ) : null}

      {section === "templates" ? (
        <div className="grid gap-4 md:grid-cols-2">
          {props.templates.length === 0 ? (
            <div className="rounded-lg border p-6 text-sm text-muted-foreground md:col-span-2">
              No sales templates found yet. Create templates in Knowledge Base or save a draft from the Message Composer.
            </div>
          ) : (
            props.templates.map((tpl) => (
              <article key={tpl.id} className="space-y-2 rounded-lg border bg-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Badge variant="outline">{tpl.channel}</Badge>
                    <Badge variant={tpl.status === "approved" ? "secondary" : "outline"}>
                      {tpl.status}
                    </Badge>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setSection("composer")}
                  >
                    Use in Composer
                  </Button>
                </div>
                <h3 className="font-medium">{tpl.title}</h3>
                <pre className="whitespace-pre-wrap rounded bg-muted/40 p-2.5 font-sans text-xs">
                  {tpl.template_text}
                </pre>
              </article>
            ))
          )}
        </div>
      ) : null}

      {section === "integrations" ? (
        <IntegrationsAndComplianceSection
          providers={props.providers}
          complianceSettings={props.complianceSettings}
          canApprove={props.canApprove}
        />
      ) : null}

      {section === "analytics" ? (
        <AnalyticsSection messages={props.messages} campaigns={props.campaigns} />
      ) : null}
    </div>
  );
}

function CampaignsSection({
  campaigns,
  prospects,
  templates,
  members,
  activeBusinessUnitName,
}: {
  campaigns: OutreachWorkspaceProps["campaigns"];
  prospects: OutreachWorkspaceProps["prospects"];
  templates: OutreachWorkspaceProps["templates"];
  members: OutreachWorkspaceProps["members"];
  activeBusinessUnitName: string;
}) {
  const [minScore, setMinScore] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [batchMsg, setBatchMsg] = useState("");
  const [state, action, pending] = useActionState<OutreachActionState, FormData>(
    createOutreachCampaignAction,
    {},
  );

  const eligibleProspects = prospects.filter(
    (p) => (p.lead_score ?? 0) >= minScore,
  );

  function toggleProspect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function generateCampaignDrafts(campaignId: string) {
    setGeneratingId(campaignId);
    setBatchMsg("");
    const res = await fetch(`/api/outreach/campaigns/${campaignId}/generate`, {
      method: "POST",
    });
    const body = await res.json().catch(() => ({ error: "Generation failed." }));
    if (!res.ok) {
      setBatchMsg(body.error ?? "Batch generation failed.");
    } else {
      setBatchMsg(
        `Generated ${body.draftedCount}/${body.totalProspects} personalized Drafts. Review them in Approval Queue before sending.`,
      );
    }
    setGeneratingId(null);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_420px]">
      <div className="space-y-3">
        <h2 className="text-base font-semibold">
          Outreach Campaigns ({activeBusinessUnitName})
        </h2>
        {batchMsg ? <p role="status" className="text-xs text-muted-foreground">{batchMsg}</p> : null}
        {campaigns.length === 0 ? (
          <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
            No outreach campaigns created yet.
          </div>
        ) : (
          campaigns.map((c) => (
            <article key={c.id} className="space-y-2 rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="outline">{c.channel}</Badge>
                    <Badge variant="outline">{c.status}</Badge>
                    <span className="text-xs text-muted-foreground">
                      Min score: {c.min_lead_score}
                    </span>
                  </div>
                  <h3 className="mt-1 font-medium">{c.name}</h3>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={generatingId === c.id}
                  onClick={() => generateCampaignDrafts(c.id)}
                >
                  {generatingId === c.id
                    ? "Drafting..."
                    : "Generate personalized drafts"}
                </Button>
              </div>
              {c.target_audience ? (
                <p className="text-xs text-muted-foreground">
                  Audience: {c.target_audience}
                </p>
              ) : null}
              {c.objective ? <p className="text-xs">{c.objective}</p> : null}
            </article>
          ))
        )}
      </div>

      <form action={action} className="space-y-3 rounded-lg border bg-card p-4">
        <h3 className="text-sm font-semibold">Create Outreach Campaign</h3>
        <div className="space-y-1.5">
          <Label htmlFor="camp-name">Campaign name</Label>
          <Input id="camp-name" name="name" required />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="camp-ch">Channel</Label>
            <select
              id="camp-ch"
              name="channel"
              defaultValue="whatsapp"
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            >
              <option value="whatsapp">WhatsApp</option>
              <option value="email">Email</option>
              <option value="linkedin">LinkedIn</option>
              <option value="instagram">Instagram</option>
              <option value="voice">Voice script</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="camp-score">Min lead score</Label>
            <Input
              id="camp-score"
              name="minLeadScore"
              type="number"
              min={0}
              max={100}
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value) || 0)}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="camp-aud">Target audience</Label>
          <Input id="camp-aud" name="targetAudience" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="camp-obj">Campaign objective</Label>
          <Textarea id="camp-obj" name="objective" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="camp-tpl">Message template</Label>
            <select
              id="camp-tpl"
              name="templateId"
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">None</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>{t.title}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="camp-owner">Assigned owner</Label>
            <select
              id="camp-owner"
              name="assignedOwner"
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
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="camp-start">Start date</Label>
            <Input id="camp-start" name="startDate" type="date" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="camp-end">End date</Label>
            <Input id="camp-end" name="endDate" type="date" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>
            Select CRM prospects (score ≥ {minScore}: {eligibleProspects.length})
          </Label>
          <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border p-2 text-xs">
            {eligibleProspects.length === 0 ? (
              <p className="text-muted-foreground">No prospects meet the score threshold.</p>
            ) : (
              eligibleProspects.map((p) => (
                <label key={p.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    name="prospectIds"
                    value={p.id}
                    checked={selectedIds.includes(p.id)}
                    onChange={() => toggleProspect(p.id)}
                  />
                  <span>
                    {p.business_name} (Score {p.lead_score})
                  </span>
                </label>
              ))
            )}
          </div>
        </div>
        {state.error ? <p role="alert" className="text-xs text-destructive">{state.error}</p> : null}
        {state.success ? <p role="status" className="text-xs">{state.success}</p> : null}
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Creating campaign..." : "Create campaign"}
        </Button>
      </form>
    </div>
  );
}

function ApprovalQueueSection({
  messages,
  prospectMap,
  canApprove,
  onEdit,
}: {
  messages: OutreachMessageRow[];
  prospectMap: Map<string, OutreachWorkspaceProps["prospects"][number]>;
  canApprove: boolean;
  onEdit: (m: OutreachMessageRow) => void;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const queue = messages.filter((m) =>
    ["draft", "pending_approval", "rejected"].includes(m.status),
  );

  async function decide(
    decision: "submit" | "approve" | "reject" | "cancel",
    ids: string[],
  ) {
    if (ids.length === 0) return;
    setBusy(true);
    setStatusMsg("");
    const res = await submitApprovalDecisionAction({
      messageIds: ids,
      decision,
      notes,
    });
    setStatusMsg(res.success ?? res.error ?? "");
    if (!res.error) setSelectedIds([]);
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Human Approval Queue</h2>
          <p className="text-xs text-muted-foreground">
            Mandatory human approval gate. Editing an approved message invalidates approval automatically.
          </p>
        </div>
        {canApprove && selectedIds.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => decide("approve", selectedIds)}
            >
              Approve selected ({selectedIds.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={busy}
              onClick={() => decide("reject", selectedIds)}
            >
              Reject selected
            </Button>
          </div>
        ) : null}
      </div>

      <div className="max-w-md">
        <Input
          placeholder="Optional reviewer note / rejection reason..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      {statusMsg ? <p role="status" className="text-xs text-muted-foreground">{statusMsg}</p> : null}

      {queue.length === 0 ? (
        <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
          No drafts or pending approvals in the queue.
        </div>
      ) : (
        <div className="space-y-3">
          {queue.map((m) => (
            <article key={m.id} className="space-y-2.5 rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    aria-label={`Select message ${m.id}`}
                    checked={selectedIds.includes(m.id)}
                    onChange={() =>
                      setSelectedIds((prev) =>
                        prev.includes(m.id)
                          ? prev.filter((id) => id !== m.id)
                          : [...prev, m.id],
                      )
                    }
                  />
                  <Badge variant="outline">{m.channel}</Badge>
                  <Badge variant={m.status === "rejected" ? "destructive" : "outline"}>
                    {m.status}
                  </Badge>
                  <span className="font-medium">
                    {prospectMap.get(m.prospect_id)?.business_name ?? "Prospect"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onEdit(m)}
                  >
                    Edit
                  </Button>
                  {m.status === "draft" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => decide("submit", [m.id])}
                    >
                      Submit
                    </Button>
                  ) : null}
                  {canApprove ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => decide("approve", [m.id])}
                      >
                        Approve
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={busy}
                        onClick={() => decide("reject", [m.id])}
                      >
                        Reject
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
              {m.subject ? (
                <p className="text-xs font-medium">Subject: {m.subject}</p>
              ) : null}
              <pre className="whitespace-pre-wrap rounded bg-muted/40 p-3 font-sans text-xs">
                {m.body}
              </pre>
              {m.rejection_reason ? (
                <p className="text-xs text-destructive">
                  Rejection reason: {m.rejection_reason}
                </p>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function SentAndDeliverySection({
  messages,
  events,
  prospectMap,
  canSend,
}: {
  messages: OutreachMessageRow[];
  events: OutreachWorkspaceProps["events"];
  prospectMap: Map<string, OutreachWorkspaceProps["prospects"][number]>;
  canSend: boolean;
}) {
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [msgStatus, setMsgStatus] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const dispatchableOrSent = messages.filter((m) =>
    ["approved", "scheduled", "sending", "sent", "delivered", "failed"].includes(
      m.status,
    ),
  );

  async function dispatchMessage(
    messageId: string,
    manualConfirmation = false,
  ) {
    setSendingId(messageId);
    setMsgStatus("");
    const res = await fetch("/api/outreach/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId, manualConfirmation }),
    });
    const body = await res.json().catch(() => ({ error: "Dispatch failed." }));
    if (!res.ok) {
      setMsgStatus(
        `${body.error ?? "Could not send."}${
          Array.isArray(body.reasons) && body.reasons.length > 0
            ? ` (${body.reasons.join("; ")})`
            : ""
        }`,
      );
    } else {
      setMsgStatus(
        `Dispatched via ${body.provider}${
          body.providerMessageId ? ` (ID: ${body.providerMessageId})` : ""
        }.`,
      );
    }
    setSendingId(null);
  }

  return (
    <div className="space-y-5">
      {msgStatus ? (
        <p role="status" className="rounded-md border p-3 text-xs">
          {msgStatus}
        </p>
      ) : null}

      <div className="space-y-3">
        <h2 className="text-base font-semibold">
          Approved & Sent Messages
        </h2>
        {dispatchableOrSent.length === 0 ? (
          <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
            No approved or sent messages yet.
          </div>
        ) : (
          dispatchableOrSent.map((m) => (
            <article key={m.id} className="space-y-2 rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{m.channel}</Badge>
                  <Badge
                    variant={
                      m.status === "delivered" || m.status === "sent"
                        ? "secondary"
                        : m.status === "failed"
                          ? "destructive"
                          : "outline"
                    }
                  >
                    {m.status}
                  </Badge>
                  <span className="font-medium">
                    {prospectMap.get(m.prospect_id)?.business_name ?? "Prospect"}
                  </span>
                  {m.provider_message_id ? (
                    <span className="text-xs text-muted-foreground">
                      Provider ID: {m.provider_message_id}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      await navigator.clipboard.writeText(
                        m.subject ? `${m.subject}\n\n${m.body}` : m.body,
                      );
                      setCopiedId(m.id);
                      setTimeout(() => setCopiedId(null), 2000);
                    }}
                  >
                    {copiedId === m.id ? "Copied" : "Copy"}
                  </Button>
                  {canSend &&
                  ["approved", "scheduled", "failed"].includes(m.status) ? (
                    <>
                      {["email", "whatsapp", "voice"].includes(m.channel) ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={sendingId === m.id}
                          onClick={() => dispatchMessage(m.id, false)}
                        >
                          {sendingId === m.id ? "Sending..." : "Send via Provider"}
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={sendingId === m.id}
                        onClick={() => dispatchMessage(m.id, true)}
                      >
                        Log Manual Send
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
              {m.subject ? (
                <p className="text-xs font-medium">Subject: {m.subject}</p>
              ) : null}
              <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                {m.body}
              </p>
              {m.error_message ? (
                <p className="text-xs text-destructive">
                  Error: {m.error_message}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
                {m.approved_at ? (
                  <span>Approved: {new Date(m.approved_at).toLocaleString()}</span>
                ) : null}
                {m.sent_at ? (
                  <span>Sent: {new Date(m.sent_at).toLocaleString()}</span>
                ) : null}
                {m.delivered_at ? (
                  <span>Delivered: {new Date(m.delivered_at).toLocaleString()}</span>
                ) : null}
                {m.replied_at ? (
                  <span>Replied: {new Date(m.replied_at).toLocaleString()}</span>
                ) : null}
              </div>
            </article>
          ))
        )}
      </div>

      <section className="space-y-2 rounded-lg border bg-card p-4">
        <h3 className="text-sm font-semibold">Recent Outreach Events Audit</h3>
        {events.length === 0 ? (
          <p className="text-xs text-muted-foreground">No outreach events recorded yet.</p>
        ) : (
          <div className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
            {events.slice(0, 30).map((ev) => (
              <div key={ev.id} className="flex flex-wrap justify-between gap-2 border-b pb-1">
                <span>
                  <Badge variant="outline" className="mr-1.5">{ev.event_type}</Badge>
                  {ev.provider ? `via ${ev.provider}` : ""}
                </span>
                <time className="text-muted-foreground">
                  {new Date(ev.occurred_at).toLocaleString()}
                </time>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function IntegrationsAndComplianceSection({
  providers,
  complianceSettings,
  canApprove,
}: {
  providers: OutreachWorkspaceProps["providers"];
  complianceSettings: OutreachWorkspaceProps["complianceSettings"];
  canApprove: boolean;
}) {
  const [verifying, setVerifying] = useState<string | null>(null);
  const [verifyMsg, setVerifyMsg] = useState("");
  const [state, action, pending] = useActionState<OutreachActionState, FormData>(
    updateComplianceSettingsAction,
    {},
  );

  async function verifyChannel(channel: string) {
    setVerifying(channel);
    setVerifyMsg("");
    const res = await verifyChannelProviderAction(channel);
    setVerifyMsg(res.success ?? res.error ?? "");
    setVerifying(null);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="space-y-3">
        <h2 className="text-base font-semibold">Channel Provider Integrations</h2>
        {verifyMsg ? <p role="status" className="text-xs">{verifyMsg}</p> : null}
        {providers.map((p) => (
          <article key={p.channel} className="space-y-2 rounded-lg border bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-medium">{p.displayName}</h3>
                <p className="text-xs text-muted-foreground">
                  Provider: {p.providerName} • Webhook: <code>{p.webhookEndpoint}</code>
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!canApprove || verifying === p.channel}
                onClick={() => verifyChannel(p.channel)}
              >
                {verifying === p.channel ? "Verifying..." : "Verify"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{p.capabilities.notes}</p>
            {p.missingEnvVars.length > 0 ? (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Missing server env vars: {p.missingEnvVars.join(", ")}
              </p>
            ) : null}
          </article>
        ))}
      </section>

      <form action={action} className="space-y-3 rounded-lg border bg-card p-5">
        <h2 className="text-base font-semibold">
          Compliance & Rate Limit Settings (India-first + Global)
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="set-cc">Default country code</Label>
            <Input id="set-cc" name="defaultCountryCode" defaultValue={complianceSettings.defaultCountryCode} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="set-tz">Timezone</Label>
            <Input id="set-tz" name="timezone" defaultValue={complianceSettings.timezone} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="set-daily">Daily org send limit</Label>
            <Input id="set-daily" name="dailyOrgLimit" type="number" defaultValue={complianceSettings.dailyOrgLimit} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="set-hourly">Hourly org send limit</Label>
            <Input id="set-hourly" name="hourlyOrgLimit" type="number" defaultValue={complianceSettings.hourlyOrgLimit} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="set-cool">Prospect cooldown (hours)</Label>
            <Input id="set-cool" name="perProspectCooldownHours" type="number" defaultValue={complianceSettings.perProspectCooldownHours} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="set-qs">Quiet start (hr)</Label>
              <Input id="set-qs" name="quietHoursStart" type="number" defaultValue={complianceSettings.quietHoursStart} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="set-qe">Quiet end (hr)</Label>
              <Input id="set-qe" name="quietHoursEnd" type="number" defaultValue={complianceSettings.quietHoursEnd} />
            </div>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" name="enforceExplicitConsent" defaultChecked={complianceSettings.enforceExplicitConsent} />
          Enforce explicit consent or documented lawful basis before sending
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" name="enforceTraiDndIndia" defaultChecked={complianceSettings.enforceTraiDndIndia} />
          Enforce India TRAI DND check on WhatsApp & Voice sends
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" name="enforceDpdpNotice" defaultChecked={complianceSettings.enforceDpdpNotice} />
          Track India DPDP privacy notice checks
        </label>

        {state.error ? <p role="alert" className="text-xs text-destructive">{state.error}</p> : null}
        {state.success ? <p role="status" className="text-xs">{state.success}</p> : null}

        <Button type="submit" disabled={!canApprove || pending}>
          {pending ? "Saving..." : canApprove ? "Save compliance settings" : "Manager/Admin role required"}
        </Button>
      </form>
    </div>
  );
}

function AnalyticsSection({
  messages,
  campaigns,
}: {
  messages: OutreachMessageRow[];
  campaigns: OutreachWorkspaceProps["campaigns"];
}) {
  const byChannel = ["whatsapp", "email", "linkedin", "instagram", "voice"].map(
    (ch) => {
      const subset = messages.filter((m) => m.channel === ch);
      return {
        channel: ch,
        total: subset.length,
        approved: subset.filter((m) => m.status === "approved").length,
        sent: subset.filter((m) => ["sent", "delivered"].includes(m.status)).length,
        delivered: subset.filter((m) => m.status === "delivered").length,
        replied: subset.filter((m) => Boolean(m.replied_at)).length,
        failed: subset.filter((m) => m.status === "failed").length,
      };
    },
  );

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold">Outreach Analytics (Genuine DB Totals)</h2>
        <p className="text-xs text-muted-foreground">
          Counts reflect stored database records and confirmed provider webhooks only. Active campaigns: {campaigns.length}.
        </p>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-b bg-muted/40">
            <tr>
              <th className="px-4 py-3 text-left">Channel</th>
              <th className="px-4 py-3 text-left">Total Messages</th>
              <th className="px-4 py-3 text-left">Approved</th>
              <th className="px-4 py-3 text-left">Sent</th>
              <th className="px-4 py-3 text-left">Delivered (Confirmed)</th>
              <th className="px-4 py-3 text-left">Replied (Confirmed)</th>
              <th className="px-4 py-3 text-left">Failed</th>
            </tr>
          </thead>
          <tbody>
            {byChannel.map((row) => (
              <tr key={row.channel} className="border-b last:border-0">
                <td className="px-4 py-3 font-medium capitalize">{row.channel}</td>
                <td className="px-4 py-3">{row.total}</td>
                <td className="px-4 py-3">{row.approved}</td>
                <td className="px-4 py-3">{row.sent}</td>
                <td className="px-4 py-3">{row.delivered}</td>
                <td className="px-4 py-3">{row.replied}</td>
                <td className="px-4 py-3">{row.failed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
