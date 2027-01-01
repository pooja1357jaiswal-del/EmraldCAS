"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import {
  addConversationNoteAction,
  recordConversationMessageAction,
  saveAiCorrectionAction,
  saveReplyAsTemplateAction,
  submitReplyDraftForApprovalAction,
  updateConversationStatusAction,
  updateObjectionStatusAction,
  type ConversationActionState,
} from "@/app/(dashboard)/conversation-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  CONVERSATION_INTENTS,
  CONVERSATION_OBJECTION_CATEGORIES,
  CONVERSATION_SENTIMENTS,
  LEAD_TEMPERATURES,
  RESPONSE_STYLES,
  SUMMARY_TYPES,
} from "@/lib/conversations/types";
import type { ConversationInboxProps, ConversationRow } from "./types";

type ViewMode = "inbox" | "objections" | "analytics" | "voice";

const BUCKETS = [
  { id: "all", label: "All conversations" },
  { id: "unread", label: "Unread" },
  { id: "interested", label: "Interested" },
  { id: "high_priority", label: "High priority" },
  { id: "objections", label: "Objections" },
  { id: "meeting_requests", label: "Meeting requests" },
  { id: "follow_up_required", label: "Follow-up required" },
  { id: "waiting_for_response", label: "Waiting for response" },
  { id: "closed", label: "Closed" },
] as const;

export function ConversationInbox(props: ConversationInboxProps) {
  const [view, setView] = useState<ViewMode>(() => {
    if (props.initialView === "objections") return "objections";
    if (props.initialView === "analytics") return "analytics";
    if (props.initialView === "voice") return "voice";
    return "inbox";
  });
  const [bucket, setBucket] = useState<string>("all");
  const [selectedId, setSelectedId] = useState<string>(
    props.conversations[0]?.id ?? "",
  );

  // Filters
  const [channelFilter, setChannelFilter] = useState("all");
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [intentFilter, setIntentFilter] = useState("all");
  const [tempFilter, setTempFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("");

  const prospectMap = useMemo(
    () => new Map(props.prospects.map((p) => [p.id, p])),
    [props.prospects],
  );
  const researchMap = useMemo(
    () => new Map(props.researchReports.map((r) => [r.prospect_id, r])),
    [props.researchReports],
  );

  const filteredConversations = useMemo(() => {
    return props.conversations.filter((c) => {
      if (bucket === "unread" && c.unread_count === 0 && c.status !== "unread")
        return false;
      if (
        bucket === "interested" &&
        ![
          "interested",
          "strong_buying_intent",
          "wants_pricing",
          "wants_meeting",
          "wants_demo",
        ].includes(c.intent)
      )
        return false;
      if (
        bucket === "high_priority" &&
        !["urgent", "high"].includes(c.priority) &&
        c.lead_temperature !== "hot"
      )
        return false;
      if (bucket === "objections" && !c.has_open_objection) return false;
      if (bucket === "meeting_requests" && !c.meeting_requested) return false;
      if (bucket === "follow_up_required" && c.status !== "follow_up_required")
        return false;
      if (
        bucket === "waiting_for_response" &&
        c.status !== "waiting_for_response"
      )
        return false;
      if (bucket === "closed" && c.status !== "closed") return false;

      if (channelFilter !== "all" && c.channel !== channelFilter) return false;
      if (assigneeFilter !== "all" && c.assigned_salesperson !== assigneeFilter)
        return false;
      if (intentFilter !== "all" && c.intent !== intentFilter) return false;
      if (tempFilter !== "all" && c.lead_temperature !== tempFilter) return false;
      if (dateFilter && !(c.last_message_at ?? c.created_at).startsWith(dateFilter))
        return false;
      return true;
    });
  }, [
    props.conversations,
    bucket,
    channelFilter,
    assigneeFilter,
    intentFilter,
    tempFilter,
    dateFilter,
  ]);

  const activeConv: ConversationRow | null =
    filteredConversations.find((c) => c.id === selectedId) ??
    filteredConversations[0] ??
    null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            Conversation Intelligence & AI Objection Handling
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Unified inbox, reply analysis, objection coaching, and next-best-action guidance for{" "}
            <strong>{props.activeBusinessUnit.name}</strong>.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant={props.aiConfigured ? "secondary" : "outline"}>
            AI Engine: {props.aiConfigured ? "Configured" : "Not configured"}
          </Badge>
          {props.channelStatuses.map((ch) => (
            <Badge key={ch.channel} variant="outline">
              {ch.channel}: {ch.configured ? ch.providerName : "manual record"}
            </Badge>
          ))}
        </div>
      </div>

      {props.unavailable ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
          Conversation Intelligence tables are unavailable until migration{" "}
          <code>20261226001500_conversation_intelligence_schema.sql</code> is applied.
          No metrics are fabricated.
        </div>
      ) : null}

      <div className="flex flex-wrap gap-1 border-b">
        {[
          ["inbox", "Unified Inbox"],
          ["objections", `Objection Intelligence (${props.objections.length})`],
          ["voice", "Voice Transcripts"],
          ["analytics", "Conversation Analytics"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`border-b-2 px-3 py-2 text-sm transition-colors ${
              view === id
                ? "border-foreground font-medium text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setView(id as ViewMode)}
          >
            {label}
          </button>
        ))}
      </div>

      {view === "inbox" ? (
        <InboxView
          props={props}
          bucket={bucket}
          setBucket={setBucket}
          channelFilter={channelFilter}
          setChannelFilter={setChannelFilter}
          assigneeFilter={assigneeFilter}
          setAssigneeFilter={setAssigneeFilter}
          intentFilter={intentFilter}
          setIntentFilter={setIntentFilter}
          tempFilter={tempFilter}
          setTempFilter={setTempFilter}
          dateFilter={dateFilter}
          setDateFilter={setDateFilter}
          filteredConversations={filteredConversations}
          activeConv={activeConv}
          onSelect={setSelectedId}
          prospectMap={prospectMap}
          researchMap={researchMap}
        />
      ) : null}

      {view === "objections" ? (
        <ObjectionIntelligenceView
          objections={props.objections}
          prospectMap={prospectMap}
        />
      ) : null}

      {view === "voice" ? (
        <VoiceTranscriptPanel
          prospects={props.prospects}
          initialProspectId={props.initialProspectId}
        />
      ) : null}

      {view === "analytics" ? (
        <ConversationAnalyticsView props={props} />
      ) : null}
    </div>
  );
}

function InboxView({
  props,
  bucket,
  setBucket,
  channelFilter,
  setChannelFilter,
  assigneeFilter,
  setAssigneeFilter,
  intentFilter,
  setIntentFilter,
  tempFilter,
  setTempFilter,
  dateFilter,
  setDateFilter,
  filteredConversations,
  activeConv,
  onSelect,
  prospectMap,
  researchMap,
}: {
  props: ConversationInboxProps;
  bucket: string;
  setBucket: (v: string) => void;
  channelFilter: string;
  setChannelFilter: (v: string) => void;
  assigneeFilter: string;
  setAssigneeFilter: (v: string) => void;
  intentFilter: string;
  setIntentFilter: (v: string) => void;
  tempFilter: string;
  setTempFilter: (v: string) => void;
  dateFilter: string;
  setDateFilter: (v: string) => void;
  filteredConversations: ConversationRow[];
  activeConv: ConversationRow | null;
  onSelect: (id: string) => void;
  prospectMap: Map<string, ConversationInboxProps["prospects"][number]>;
  researchMap: Map<string, ConversationInboxProps["researchReports"][number]>;
}) {
  const [replyStyle, setReplyStyle] = useState("consultative");
  const [replySubject, setReplySubject] = useState("");
  const [replyDraft, setReplyDraft] = useState("");
  const [replyOptions, setReplyOptions] = useState<{
    recommendedResponse: string;
    alternativeResponse: string;
    shortResponse: string;
  } | null>(null);
  const [aiMsg, setAiMsg] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [summaryType, setSummaryType] = useState("short");
  const [templateTitle, setTemplateTitle] = useState("");

  const [msgState, msgAction, msgPending] = useActionState<
    ConversationActionState,
    FormData
  >(recordConversationMessageAction, {});
  const [noteState, noteAction, notePending] = useActionState<
    ConversationActionState,
    FormData
  >(addConversationNoteAction, {});
  const [corrState, corrAction, corrPending] = useActionState<
    ConversationActionState,
    FormData
  >(saveAiCorrectionAction, {});

  const convMessages = activeConv
    ? props.messages.filter((m) => m.conversation_id === activeConv.id)
    : [];
  const convAnalyses = activeConv
    ? props.analyses.filter((a) => a.conversation_id === activeConv.id)
    : [];
  const latestAnalysis = convAnalyses[0] ?? null;
  const convObjections = activeConv
    ? props.objections.filter((o) => o.conversation_id === activeConv.id)
    : [];
  const convNotes = activeConv
    ? props.notes.filter((n) => n.conversation_id === activeConv.id)
    : [];
  const convSummaries = activeConv
    ? props.summaries.filter((s) => s.conversation_id === activeConv.id)
    : [];
  const activeProspect = activeConv
    ? prospectMap.get(activeConv.prospect_id) ?? null
    : null;
  const activeResearch = activeConv
    ? researchMap.get(activeConv.prospect_id) ?? null
    : null;
  const prospectFollowUps = activeConv
    ? props.followUps.filter((f) => f.prospect_id === activeConv.prospect_id)
    : [];

  async function runAnalyze() {
    if (!activeConv) return;
    setAiBusy(true);
    setAiMsg("");
    const res = await fetch("/api/conversations/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: activeConv.id }),
    });
    const body = await res.json().catch(() => ({ error: "Analysis failed." }));
    setAiMsg(
      res.ok
        ? "AI reply analysis completed. Refresh to view updated classification."
        : body.error ?? "Analysis failed.",
    );
    setAiBusy(false);
  }

  async function runGenerateReplies(
    mode: "generate" | "regenerate" | "shorten" | "expand" | "change_tone",
  ) {
    if (!activeConv) return;
    setAiBusy(true);
    setAiMsg("");
    const res = await fetch("/api/conversations/generate-reply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        conversationId: activeConv.id,
        style: replyStyle,
        mode,
        existingDraft: replyDraft || undefined,
      }),
    });
    const body = await res.json().catch(() => ({ error: "Generation failed." }));
    if (!res.ok) {
      setAiMsg(body.error ?? "Could not generate replies.");
    } else {
      setReplyOptions(body.options);
      setReplyDraft(body.options.recommendedResponse ?? "");
      setReplySubject(body.options.subject ?? "");
      setAiMsg(`Generated 3 reply options (${body.model}). Submit for approval before sending.`);
    }
    setAiBusy(false);
  }

  async function runSummarize() {
    if (!activeConv) return;
    setAiBusy(true);
    setAiMsg("");
    const res = await fetch("/api/conversations/summarize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: activeConv.id, summaryType }),
    });
    const body = await res.json().catch(() => ({ error: "Summary failed." }));
    setAiMsg(
      res.ok
        ? `Generated ${summaryType} summary (v${body.version}).`
        : body.error ?? "Could not summarize.",
    );
    setAiBusy(false);
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-2 rounded-lg border bg-card/85 p-3 sm:grid-cols-3 lg:grid-cols-5">
        <select
          aria-label="Filter channel"
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value)}
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        >
          <option value="all">All channels</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="email">Email</option>
          <option value="linkedin">LinkedIn</option>
          <option value="instagram">Instagram</option>
          <option value="voice">Voice</option>
        </select>
        <select
          aria-label="Filter intent"
          value={intentFilter}
          onChange={(e) => setIntentFilter(e.target.value)}
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        >
          <option value="all">All intents</option>
          {CONVERSATION_INTENTS.map((i) => (
            <option key={i} value={i}>{i.replaceAll("_", " ")}</option>
          ))}
        </select>
        <select
          aria-label="Filter temperature"
          value={tempFilter}
          onChange={(e) => setTempFilter(e.target.value)}
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        >
          <option value="all">All temperatures</option>
          {LEAD_TEMPERATURES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <select
          aria-label="Filter salesperson"
          value={assigneeFilter}
          onChange={(e) => setAssigneeFilter(e.target.value)}
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        >
          <option value="all">All salespeople</option>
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
          className="h-8 text-xs"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[260px_1fr_320px]">
        {/* LEFT SIDEBAR */}
        <aside className="space-y-4">
          <div className="space-y-1 rounded-lg border bg-card/85 p-3">
            {BUCKETS.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBucket(b.id)}
                className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs ${
                  bucket === b.id
                    ? "bg-muted font-medium"
                    : "text-muted-foreground hover:bg-muted/50"
                }`}
              >
                <span>{b.label}</span>
              </button>
            ))}
          </div>

          <div className="max-h-[420px] space-y-1.5 overflow-y-auto rounded-lg border bg-card/85 p-3">
            {filteredConversations.length === 0 ? (
              <p className="p-2 text-xs text-muted-foreground">
                No conversations match this filter.
              </p>
            ) : (
              filteredConversations.map((c) => {
                const p = prospectMap.get(c.prospect_id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelect(c.id)}
                    className={`w-full space-y-1 rounded-md border p-2.5 text-left text-xs transition-colors ${
                      activeConv?.id === c.id
                        ? "border-foreground bg-muted/60"
                        : "border-transparent hover:bg-muted/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate font-medium">
                        {p?.business_name ?? "Prospect"}
                      </span>
                      {c.unread_count > 0 ? (
                        <Badge variant="secondary">{c.unread_count}</Badge>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <Badge variant="outline" className="text-[10px]">
                        {c.channel}
                      </Badge>
                      <Badge variant="outline" className="text-[10px]">
                        {c.lead_temperature}
                      </Badge>
                      <Badge variant="outline" className="text-[10px]">
                        {c.intent.replaceAll("_", " ")}
                      </Badge>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <form action={msgAction} className="space-y-2 rounded-lg border bg-card/85 p-3 text-xs">
            <p className="font-semibold">Record Manual Message</p>
            <select
              name="prospectId"
              defaultValue={props.initialProspectId ?? props.prospects[0]?.id ?? ""}
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
              required
            >
              <option value="">Select prospect...</option>
              {props.prospects.map((p) => (
                <option key={p.id} value={p.id}>{p.business_name}</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                name="channel"
                defaultValue="whatsapp"
                className="h-8 rounded-md border border-input bg-background px-1.5 text-xs"
              >
                <option value="whatsapp">WhatsApp</option>
                <option value="email">Email</option>
                <option value="linkedin">LinkedIn</option>
                <option value="instagram">Instagram</option>
                <option value="voice">Voice</option>
              </select>
              <select
                name="direction"
                defaultValue="inbound"
                className="h-8 rounded-md border border-input bg-background px-1.5 text-xs"
              >
                <option value="inbound">Inbound</option>
                <option value="outbound">Outbound</option>
              </select>
            </div>
            <Textarea
              name="content"
              placeholder="Paste actual prospect reply or message..."
              className="min-h-20 text-xs"
              required
            />
            {msgState.error ? <p role="alert" className="text-destructive">{msgState.error}</p> : null}
            {msgState.success ? <p role="status">{msgState.success}</p> : null}
            <Button type="submit" size="sm" disabled={msgPending} className="w-full">
              {msgPending ? "Saving..." : "Record & Analyze"}
            </Button>
          </form>
        </aside>

        {/* MAIN PANEL */}
        <section className="space-y-4 rounded-lg border bg-card/85 p-5">
          {!activeConv ? (
            <div className="flex min-h-64 items-center justify-center text-sm text-muted-foreground">
              Select a conversation or record an inbound message to begin analysis.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2 border-b pb-3">
                <div>
                  <h2 className="text-lg font-semibold">
                    {activeProspect?.business_name ?? "Prospect"}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {props.activeBusinessUnit.name} • {activeConv.channel.toUpperCase()} •{" "}
                    {activeProspect?.email ?? activeProspect?.phone ?? "No direct contact info"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="outline">{activeConv.status}</Badge>
                  <Badge variant={activeConv.lead_temperature === "hot" ? "destructive" : "secondary"}>
                    {activeConv.lead_temperature}
                  </Badge>
                  {activeConv.requires_human_review ? (
                    <Badge variant="destructive">Needs review</Badge>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      updateConversationStatusAction({
                        conversationId: activeConv.id,
                        status: activeConv.status === "closed" ? "open" : "closed",
                      })
                    }
                  >
                    {activeConv.status === "closed" ? "Reopen" : "Close"}
                  </Button>
                </div>
              </div>

              {/* Conversation Thread */}
              <div className="max-h-72 space-y-2.5 overflow-y-auto rounded-md border bg-muted/20 p-3">
                {convMessages.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No messages stored in this thread yet.</p>
                ) : (
                  convMessages.map((m) => (
                    <div
                      key={m.id}
                      className={`max-w-[85%] rounded-lg border p-3 text-xs ${
                        m.direction === "inbound"
                          ? "mr-auto bg-background"
                          : "ml-auto bg-muted/70"
                      }`}
                    >
                      <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                        <span className="font-semibold uppercase">{m.direction}</span>
                        <span>• {m.channel}</span>
                        <span>• {new Date(m.sent_or_received_at).toLocaleString()}</span>
                        {m.provider_status ? <span>• {m.provider_status}</span> : null}
                        {m.message_classification ? (
                          <Badge variant="outline" className="text-[9px]">
                            {m.message_classification}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="whitespace-pre-wrap">{m.content}</p>
                    </div>
                  ))
                )}
              </div>

              {/* AI Actions Toolbar */}
              <div className="flex flex-wrap items-center gap-2 border-y py-3">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={aiBusy || !props.aiConfigured}
                  onClick={runAnalyze}
                >
                  Analyze Latest Reply
                </Button>
                <select
                  aria-label="Reply style"
                  value={replyStyle}
                  onChange={(e) => setReplyStyle(e.target.value)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                >
                  {RESPONSE_STYLES.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  disabled={aiBusy || !props.aiConfigured}
                  onClick={() => runGenerateReplies("generate")}
                >
                  Generate 3 Reply Options
                </Button>
                <select
                  aria-label="Summary type"
                  value={summaryType}
                  onChange={(e) => setSummaryType(e.target.value)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                >
                  {SUMMARY_TYPES.map((st) => (
                    <option key={st} value={st}>{st.replaceAll("_", " ")}</option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={aiBusy || !props.aiConfigured}
                  onClick={runSummarize}
                >
                  Summarize
                </Button>
              </div>

              {aiMsg ? <p role="status" className="text-xs text-muted-foreground">{aiMsg}</p> : null}

              {replyOptions ? (
                <div className="grid gap-2 md:grid-cols-3 text-xs">
                  {[
                    ["Recommended", replyOptions.recommendedResponse],
                    ["Alternative", replyOptions.alternativeResponse],
                    ["Short", replyOptions.shortResponse],
                  ].map(([label, text]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setReplyDraft(text)}
                      className="rounded-md border p-2.5 text-left hover:bg-muted/50"
                    >
                      <p className="font-semibold">{label}</p>
                      <p className="mt-1 line-clamp-4 text-muted-foreground">{text}</p>
                    </button>
                  ))}
                </div>
              ) : null}

              {/* Reply Composer (always routes through Step 14 Approval Queue) */}
              <div className="space-y-2">
                <Label htmlFor="ci-reply-draft" className="text-xs">
                  Reply Composer (AI never auto-sends — submits to Outreach Approval Queue)
                </Label>
                {activeConv.channel === "email" ? (
                  <Input
                    placeholder="Email subject..."
                    value={replySubject}
                    onChange={(e) => setReplySubject(e.target.value)}
                  />
                ) : null}
                <Textarea
                  id="ci-reply-draft"
                  value={replyDraft}
                  onChange={(e) => setReplyDraft(e.target.value)}
                  className="min-h-28"
                  placeholder="Edit or generate a grounded reply..."
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={!replyDraft.trim()}
                    onClick={async () => {
                      const res = await submitReplyDraftForApprovalAction({
                        conversationId: activeConv.id,
                        subject: replySubject,
                        body: replyDraft,
                      });
                      setAiMsg(res.success ?? res.error ?? "");
                    }}
                  >
                    Submit Reply for Approval
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={aiBusy || !props.aiConfigured || !replyDraft}
                    onClick={() => runGenerateReplies("shorten")}
                  >
                    Shorten
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={aiBusy || !props.aiConfigured || !replyDraft}
                    onClick={() => runGenerateReplies("expand")}
                  >
                    Expand
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!replyDraft}
                    onClick={async () => {
                      await navigator.clipboard.writeText(replyDraft);
                      setAiMsg("Copied reply to clipboard.");
                    }}
                  >
                    Copy
                  </Button>
                  <Input
                    placeholder="Template name..."
                    value={templateTitle}
                    onChange={(e) => setTemplateTitle(e.target.value)}
                    className="h-8 w-40 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!replyDraft.trim()}
                    onClick={async () => {
                      const res = await saveReplyAsTemplateAction({
                        title: templateTitle || `${activeConv.channel} Reply`,
                        channel: activeConv.channel,
                        body: replyDraft,
                      });
                      setAiMsg(res.success ?? res.error ?? "");
                    }}
                  >
                    Save Template
                  </Button>
                </div>
              </div>

              {/* Internal Notes */}
              <div className="space-y-2 border-t pt-3">
                <p className="text-xs font-semibold">Internal Notes</p>
                {convNotes.map((n) => (
                  <p key={n.id} className="rounded bg-muted/40 p-2 text-xs">
                    {n.note}{" "}
                    <span className="text-muted-foreground">
                      ({new Date(n.created_at).toLocaleString()})
                    </span>
                  </p>
                ))}
                <form action={noteAction} className="flex gap-2">
                  <input type="hidden" name="conversationId" value={activeConv.id} />
                  <Input name="note" placeholder="Add internal note..." className="h-8 text-xs" required />
                  <Button type="submit" size="sm" variant="outline" disabled={notePending}>
                    Add
                  </Button>
                </form>
                {noteState.error ? <p role="alert" className="text-xs text-destructive">{noteState.error}</p> : null}
              </div>
            </>
          )}
        </section>

        {/* RIGHT SIDEBAR */}
        <aside className="space-y-4">
          {activeConv ? (
            <>
              <div className="space-y-2 rounded-lg border bg-card/85 p-4 text-xs">
                <h3 className="text-sm font-semibold">Prospect & Intelligence</h3>
                <p><strong>Prospect:</strong> {activeProspect?.business_name ?? "-"}</p>
                <p><strong>Industry:</strong> {activeProspect?.industry ?? "-"}</p>
                <p><strong>Lead score:</strong> {activeProspect?.lead_score ?? 0}</p>
                <p><strong>Temperature:</strong> {activeConv.lead_temperature}</p>
                <p><strong>Intent:</strong> {activeConv.intent.replaceAll("_", " ")}</p>
                <p><strong>Sentiment:</strong> {activeConv.sentiment}</p>
                {activeConv.next_recommended_action ? (
                  <div className="rounded bg-muted/50 p-2">
                    <p className="font-semibold">
                      Next Best Action: {activeConv.next_recommended_action.replaceAll("_", " ")}
                    </p>
                    {activeConv.next_action_reason ? (
                      <p className="mt-0.5 text-muted-foreground">{activeConv.next_action_reason}</p>
                    ) : null}
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/crm/prospects/${activeConv.prospect_id}`}>CRM</Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/follow-ups?section=composer&prospectId=${activeConv.prospect_id}`}>
                      Follow-up
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/outreach?section=composer&prospectId=${activeConv.prospect_id}`}>
                      Outreach
                    </Link>
                  </Button>
                </div>
              </div>

              {activeResearch?.executive_summary ? (
                <div className="space-y-1.5 rounded-lg border bg-card/85 p-4 text-xs">
                  <h3 className="font-semibold">Research Summary</h3>
                  <p className="text-muted-foreground">{activeResearch.executive_summary}</p>
                </div>
              ) : null}

              {activeConv.ai_summary || convSummaries.length > 0 ? (
                <div className="space-y-1.5 rounded-lg border bg-card/85 p-4 text-xs">
                  <h3 className="font-semibold">AI Conversation Summary</h3>
                  <p className="text-muted-foreground">
                    {activeConv.ai_summary ?? String(convSummaries[0]?.content?.narrative ?? "")}
                  </p>
                </div>
              ) : null}

              {convObjections.length > 0 ? (
                <div className="space-y-1.5 rounded-lg border bg-card/85 p-4 text-xs">
                  <h3 className="font-semibold">Detected Objections</h3>
                  {convObjections.map((o) => (
                    <div key={o.id} className="rounded border p-2">
                      <Badge variant="outline">{o.objection_category.replaceAll("_", " ")}</Badge>
                      <p className="mt-1 font-medium">&ldquo;{o.original_statement}&rdquo;</p>
                      {o.underlying_concern_hypothesis ? (
                        <p className="mt-0.5 text-muted-foreground">
                          Hypothesis: {o.underlying_concern_hypothesis}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}

              {prospectFollowUps.length > 0 ? (
                <div className="space-y-1.5 rounded-lg border bg-card/85 p-4 text-xs">
                  <h3 className="font-semibold">Scheduled Follow-ups</h3>
                  {prospectFollowUps.slice(0, 4).map((f) => (
                    <p key={f.id}>
                      {f.title} • <Badge variant="outline">{f.status}</Badge>
                    </p>
                  ))}
                </div>
              ) : null}

              {/* Human Review / AI Correction Form */}
              <form action={corrAction} className="space-y-2 rounded-lg border bg-card/85 p-4 text-xs">
                <h3 className="font-semibold">Human Review / Correct AI</h3>
                <input type="hidden" name="conversationId" value={activeConv.id} />
                <input type="hidden" name="analysisId" value={latestAnalysis?.id ?? ""} />
                <select name="correctedIntent" defaultValue="" className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs">
                  <option value="">Keep intent ({activeConv.intent})</option>
                  {CONVERSATION_INTENTS.map((i) => (
                    <option key={i} value={i}>{i.replaceAll("_", " ")}</option>
                  ))}
                </select>
                <select name="correctedSentiment" defaultValue="" className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs">
                  <option value="">Keep sentiment ({activeConv.sentiment})</option>
                  {CONVERSATION_SENTIMENTS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <select name="correctedTemperature" defaultValue="" className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs">
                  <option value="">Keep temp ({activeConv.lead_temperature})</option>
                  {LEAD_TEMPERATURES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <Input name="correctionReason" placeholder="Reason for correction..." className="h-8 text-xs" />
                {corrState.error ? <p role="alert" className="text-destructive">{corrState.error}</p> : null}
                {corrState.success ? <p role="status">{corrState.success}</p> : null}
                <Button type="submit" size="sm" variant="outline" disabled={corrPending} className="w-full">
                  Save Human Correction
                </Button>
              </form>
            </>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

function ObjectionIntelligenceView({
  objections,
  prospectMap,
}: {
  objections: ConversationInboxProps["objections"];
  prospectMap: Map<string, ConversationInboxProps["prospects"][number]>;
}) {
  const [catFilter, setCatFilter] = useState("all");
  const filtered = objections.filter(
    (o) => catFilter === "all" || o.objection_category === catFilter,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Filter objection category"
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-2.5 text-sm"
        >
          <option value="all">All 15 objection categories ({objections.length})</option>
          {CONVERSATION_OBJECTION_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>{c.label}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
          No objections detected in this category yet.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((obj) => (
            <article key={obj.id} className="space-y-2 rounded-lg border bg-card/85 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Badge variant="outline">{obj.objection_category.replaceAll("_", " ")}</Badge>
                  <Badge variant={obj.status === "open" ? "destructive" : "secondary"}>
                    {obj.status}
                  </Badge>
                </div>
                <span className="text-muted-foreground">
                  {prospectMap.get(obj.prospect_id)?.business_name ?? "Prospect"}
                </span>
              </div>
              <p className="text-sm font-medium">&ldquo;{obj.original_statement}&rdquo;</p>
              {obj.underlying_concern_hypothesis ? (
                <p className="text-muted-foreground">
                  <strong>AI hypothesis (unconfirmed):</strong> {obj.underlying_concern_hypothesis}
                </p>
              ) : null}
              {obj.recommended_strategy ? (
                <p><strong>Strategy:</strong> {obj.recommended_strategy}</p>
              ) : null}
              {obj.suggested_reply ? (
                <div className="rounded bg-muted/50 p-2.5">
                  <strong>Suggested reply:</strong> {obj.suggested_reply}
                </div>
              ) : null}
              {obj.follow_up_question ? (
                <p><strong>Follow-up question:</strong> {obj.follow_up_question}</p>
              ) : null}
              <div className="flex gap-1.5 pt-1">
                {obj.status === "open" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => updateObjectionStatusAction({ objectionId: obj.id, status: "addressed" })}
                  >
                    Mark Addressed
                  </Button>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function VoiceTranscriptPanel({
  prospects,
  initialProspectId,
}: {
  prospects: ConversationInboxProps["prospects"];
  initialProspectId?: string;
}) {
  const [prospectId, setProspectId] = useState(
    initialProspectId ?? prospects[0]?.id ?? "",
  );
  const [transcript, setTranscript] = useState("");
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [durationSeconds, setDurationSeconds] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function submitTranscript(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatus("");
    const res = await fetch("/api/conversations/voice-transcript", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prospectId,
        transcript,
        recordingConsentConfirmed: consentConfirmed,
        durationSeconds: durationSeconds ? Number(durationSeconds) : undefined,
      }),
    });
    const body = await res.json().catch(() => ({ error: "Failed to save transcript." }));
    setStatus(
      res.ok
        ? "Voice transcript recorded and queued/analyzed in Unified Inbox."
        : body.error ?? "Failed to save transcript.",
    );
    if (res.ok) setTranscript("");
    setBusy(false);
  }

  return (
    <form onSubmit={submitTranscript} className="max-w-2xl space-y-4 rounded-lg border bg-card/85 p-5">
      <div>
        <h2 className="text-base font-semibold">Voice Conversation Transcript Intelligence</h2>
        <p className="text-xs text-muted-foreground">
          Store genuine, consented call transcripts only. Transcripts are analyzed for buying intent, objections, requirements, and next steps.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="vt-pros">Prospect</Label>
          <select
            id="vt-pros"
            value={prospectId}
            onChange={(e) => setProspectId(e.target.value)}
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            required
          >
            <option value="">Select prospect...</option>
            {prospects.map((p) => (
              <option key={p.id} value={p.id}>{p.business_name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="vt-dur">Duration (seconds, optional)</Label>
          <Input
            id="vt-dur"
            type="number"
            value={durationSeconds}
            onChange={(e) => setDurationSeconds(e.target.value)}
          />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="vt-text">Call transcript</Label>
        <Textarea
          id="vt-text"
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          className="min-h-40"
          placeholder="[00:00] Sales: ...&#10;[00:15] Prospect: ..."
          required
        />
      </div>
      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={consentConfirmed}
          onChange={(e) => setConsentConfirmed(e.target.checked)}
        />
        I confirm recording and transcription consent was obtained in accordance with applicable law.
      </label>
      {status ? <p role="status" className="text-xs">{status}</p> : null}
      <Button type="submit" disabled={busy || !prospectId}>
        {busy ? "Analyzing transcript..." : "Save & Analyze Transcript"}
      </Button>
    </form>
  );
}

function ConversationAnalyticsView({ props }: { props: ConversationInboxProps }) {
  const convs = props.conversations;
  const msgs = props.messages;
  const inbound = msgs.filter((m) => m.direction === "inbound").length;
  const outbound = msgs.filter((m) => m.direction === "outbound").length;
  const interested = convs.filter((c) =>
    ["interested", "strong_buying_intent", "wants_pricing"].includes(c.intent),
  ).length;
  const strongBuying = convs.filter(
    (c) => c.intent === "strong_buying_intent",
  ).length;
  const meetingsReq = convs.filter((c) => c.meeting_requested).length;
  const unanswered = convs.filter(
    (c) => c.status === "unread" || c.status === "waiting_for_response",
  ).length;

  const objectionCounts = new Map<string, number>();
  for (const o of props.objections) {
    objectionCounts.set(
      o.objection_category,
      (objectionCounts.get(o.objection_category) ?? 0) + 1,
    );
  }

  const cards = [
    ["Total Conversations", convs.length],
    ["Inbound Messages", inbound],
    ["Outbound Messages", outbound],
    ["Interested Prospects", interested],
    ["Strong Buying Intent", strongBuying],
    ["Objections Detected", props.objections.length],
    ["Meetings Requested", meetingsReq],
    ["Unanswered / Waiting", unanswered],
    [
      "Meeting Rate",
      convs.length > 0 ? `${Math.round((meetingsReq / convs.length) * 100)}%` : "0%",
    ],
    ["Linked CRM Deals", props.dealsCount],
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map(([label, val]) => (
          <div key={String(label)} className="rounded-lg border bg-card/85 p-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-1.5 text-2xl font-semibold">{val}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border bg-card/85 p-4">
          <h3 className="text-sm font-semibold">Objection Category Distribution</h3>
          {objectionCounts.size === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">No objections recorded yet.</p>
          ) : (
            <ul className="mt-3 space-y-1.5 text-xs">
              {[...objectionCounts.entries()].map(([cat, count]) => (
                <li key={cat} className="flex justify-between border-b pb-1">
                  <span>{cat.replaceAll("_", " ")}</span>
                  <span className="font-semibold">{count}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-lg border bg-card/85 p-4">
          <h3 className="text-sm font-semibold">Channel Performance</h3>
          <ul className="mt-3 space-y-1.5 text-xs">
            {["whatsapp", "email", "linkedin", "instagram", "voice"].map((ch) => {
              const subset = convs.filter((c) => c.channel === ch);
              return (
                <li key={ch} className="flex justify-between border-b pb-1">
                  <span className="capitalize">{ch}</span>
                  <span>
                    {subset.length} conv •{" "}
                    {subset.filter((c) => c.meeting_requested).length} meeting req
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
