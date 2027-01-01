"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useState } from "react";
import {
  BellRing,
  Bot,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  Link2,
  ListChecks,
  Plus,
  Trash2,
} from "lucide-react";
import {
  applyAgendaTemplateAction,
  approveMeetingActionItemAction,
  confirmBookingRequestAction,
  convertMeetingToDealAction,
  createAvailabilityRuleAction,
  createBookingLinkAction,
  createPostMeetingActionItemAction,
  declineBookingRequestAction,
  deleteAvailabilityRuleAction,
  processMeetingRemindersNowAction,
  saveMeetingAction,
  saveMeetingNotesAction,
  seedStarterAgendaTemplatesAction,
  updateMeetingStatusAction,
  type MeetingActionState,
} from "@/app/(dashboard)/meeting-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ExternalCalendarProviderStatus } from "@/lib/meetings/calendar-providers";
import {
  MEETING_OUTCOMES,
  MEETING_PROVIDERS,
  MEETING_STATUSES,
  MEETING_TYPES,
} from "@/lib/meetings/types";
import type {
  ActionItemRow,
  AgendaItemRow,
  AgendaTemplateRow,
  AvailabilityRuleRow,
  BookingLinkRow,
  BookingRequestRow,
  MeetingContactOption,
  MeetingNoteRow,
  MeetingProspectOption,
  MeetingRow,
} from "./types";

const STATUS_BADGE: Record<string, string> = {
  requested: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  proposed: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  pending_confirmation: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  confirmed: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
  rescheduled: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  in_progress: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  completed: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
  cancelled: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  no_show: "bg-orange-500/15 text-orange-700 dark:text-orange-300",
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function toLocalInputValue(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const offset = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

export function MeetingsWorkspace({
  businessUnitName,
  meetings,
  notes,
  availabilityRules,
  bookingLinks,
  bookingRequests,
  agendaTemplates,
  agendaItems,
  actionItems,
  prospects,
  contacts,
  members,
  aiConfigured,
  calendarProviders,
  initialProspectId,
  initialTab,
  canManageReminders,
}: {
  businessUnitName: string;
  meetings: MeetingRow[];
  notes: MeetingNoteRow[];
  availabilityRules: AvailabilityRuleRow[];
  bookingLinks: BookingLinkRow[];
  bookingRequests: BookingRequestRow[];
  agendaTemplates: AgendaTemplateRow[];
  agendaItems: AgendaItemRow[];
  actionItems: ActionItemRow[];
  prospects: MeetingProspectOption[];
  contacts: MeetingContactOption[];
  members: Array<{ user_id: string; role: string }>;
  aiConfigured: boolean;
  calendarProviders: ExternalCalendarProviderStatus[];
  initialProspectId?: string;
  initialTab?: string;
  canManageReminders: boolean;
}) {
  const [activeTab, setActiveTab] = useState(
    initialTab || (initialProspectId ? "new" : "calendar"),
  );
  const [calendarMode, setCalendarMode] = useState<"day" | "week" | "month" | "agenda">("agenda");
  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(
    meetings[0]?.id ?? null,
  );
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [createState, createAction, createPending] = useActionState<
    MeetingActionState,
    FormData
  >(saveMeetingAction, {});
  const [notesState, notesAction, notesPending] = useActionState<
    MeetingActionState,
    FormData
  >(saveMeetingNotesAction, {});
  const [availState, availAction, availPending] = useActionState<
    MeetingActionState,
    FormData
  >(createAvailabilityRuleAction, {});
  const [linkState, linkAction, linkPending] = useActionState<
    MeetingActionState,
    FormData
  >(createBookingLinkAction, {});

  const [defaultStart, setDefaultStart] = useState("");
  const [defaultEnd, setDefaultEnd] = useState("");

  const [briefingResult, setBriefingResult] = useState<Record<string, unknown> | null>(null);
  const [summaryResult, setSummaryResult] = useState<Record<string, unknown> | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const prospectMap = useMemo(
    () => new Map(prospects.map((p) => [p.id, p])),
    [prospects],
  );
  const notesMap = useMemo(
    () => new Map(notes.map((n) => [n.meeting_id, n])),
    [notes],
  );

  const [renderNowMs, setRenderNowMs] = useState<number>(0);

  useEffect(() => {
    const id = setTimeout(() => {
      const now = Date.now();
      setRenderNowMs(now);
      const s = new Date(now + 3_600_000);
      s.setMinutes(0, 0, 0);
      setDefaultStart(toLocalInputValue(s.toISOString()));
      const e = new Date(now + 5_400_000);
      e.setMinutes(0, 0, 0);
      setDefaultEnd(toLocalInputValue(e.toISOString()));
    }, 0);
    return () => clearTimeout(id);
  }, []);

  const todayIso = useMemo(
    () => (renderNowMs ? new Date(renderNowMs).toISOString().slice(0, 10) : ""),
    [renderNowMs],
  );
  const metrics = useMemo(() => {
    const nowMs = renderNowMs;
    return {
      today: todayIso ? meetings.filter((m) => m.start_at.startsWith(todayIso)).length : 0,
      upcoming: nowMs
        ? meetings.filter(
            (m) =>
              new Date(m.start_at).getTime() >= nowMs &&
              !["cancelled", "completed", "no_show"].includes(m.status),
          ).length
        : 0,
      awaiting: meetings.filter((m) =>
        ["requested", "proposed", "pending_confirmation"].includes(m.status),
      ).length,
      completed: meetings.filter((m) => m.status === "completed").length,
      cancelled: meetings.filter((m) => m.status === "cancelled").length,
      noShow: meetings.filter((m) => m.status === "no_show").length,
      pendingRequests: bookingRequests.filter((r) => r.status === "pending").length,
      deals: meetings.filter((m) => Boolean(m.deal_id)).length,
    };
  }, [meetings, bookingRequests, todayIso, renderNowMs]);

  const filteredMeetings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return meetings.filter((m) => {
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (typeFilter !== "all" && m.meeting_type !== typeFilter) return false;
      if (q) {
        const prospectName = m.prospect_id
          ? prospectMap.get(m.prospect_id)?.business_name ?? ""
          : "";
        if (
          !m.title.toLowerCase().includes(q) &&
          !prospectName.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [meetings, statusFilter, typeFilter, search, prospectMap]);

  const selectedMeeting =
    meetings.find((m) => m.id === selectedMeetingId) ?? null;
  const selectedNotes = selectedMeeting
    ? notesMap.get(selectedMeeting.id) ?? null
    : null;
  const selectedAgenda = selectedMeeting
    ? agendaItems.filter((a) => a.meeting_id === selectedMeeting.id)
    : [];
  const selectedActions = selectedMeeting
    ? actionItems.filter((a) => a.meeting_id === selectedMeeting.id)
    : [];

  const activeBriefing =
    briefingResult ?? (selectedMeeting?.ai_briefing as Record<string, unknown> | null);
  const activeSummary =
    summaryResult ?? (selectedMeeting?.ai_summary as Record<string, unknown> | null);

  async function runAiPrep(meetingId: string) {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch("/api/meetings/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to generate briefing.");
      setBriefingResult(json.briefing);
      setFeedback("AI meeting briefing generated and saved.");
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "AI briefing failed.");
    } finally {
      setAiLoading(false);
    }
  }

  async function runAiSummary(meetingId: string, sourceText: string) {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch("/api/meetings/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingId, sourceText }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to summarize meeting.");
      setSummaryResult(json.summary);
      setFeedback("AI meeting summary generated from provided notes.");
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "AI summary failed.");
    } finally {
      setAiLoading(false);
    }
  }

  const calendarGrouped = useMemo(() => {
    const now = new Date();
    const daysToShow =
      calendarMode === "day" ? 1 : calendarMode === "week" ? 7 : 31;
    const cutoff = now.getTime() + daysToShow * 86_400_000;
    const rows =
      calendarMode === "agenda"
        ? filteredMeetings
        : filteredMeetings.filter((m) => {
            const t = new Date(m.start_at).getTime();
            return t >= now.getTime() - 86_400_000 && t <= cutoff;
          });
    const map = new Map<string, MeetingRow[]>();
    for (const m of rows) {
      const day = m.start_at.slice(0, 10);
      const list = map.get(day) ?? [];
      list.push(m);
      map.set(day, list);
    }
    return Array.from(map.entries());
  }, [filteredMeetings, calendarMode]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Meeting Management & Scheduling
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {businessUnitName} · End-to-end appointments, availability, AI prep, notes, and deal handoff.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setActiveTab("booking")}
          >
            <Link2 className="mr-1.5 h-4 w-4" />
            Booking Links ({metrics.pendingRequests} pending)
          </Button>
          <Button size="sm" onClick={() => setActiveTab("new")}>
            <Plus className="mr-1.5 h-4 w-4" />
            Schedule Meeting
          </Button>
        </div>
      </div>

      {/* Real DB metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
        {[
          { label: "Today", value: metrics.today },
          { label: "Upcoming", value: metrics.upcoming },
          { label: "Awaiting confirm", value: metrics.awaiting },
          { label: "Booking requests", value: metrics.pendingRequests },
          { label: "Completed", value: metrics.completed },
          { label: "Cancelled", value: metrics.cancelled },
          { label: "No-show", value: metrics.noShow },
          { label: "Linked deals", value: metrics.deals },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border bg-card/70 px-3.5 py-3 backdrop-blur"
          >
            <p className="text-[11px] font-medium text-muted-foreground">
              {card.label}
            </p>
            <p className="mt-1 text-xl font-semibold">{card.value}</p>
          </div>
        ))}
      </div>

      {feedback ? (
        <div className="flex items-center justify-between rounded-lg border bg-card px-4 py-2 text-xs">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-muted-foreground hover:text-foreground"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Primary tabs */}
      <div className="flex flex-wrap gap-1 border-b">
        {[
          { id: "calendar", label: "Calendar & Overview" },
          { id: "new", label: "New Meeting" },
          { id: "booking", label: `Booking Links (${bookingRequests.filter((r) => r.status === "pending").length})` },
          { id: "availability", label: "Availability" },
          { id: "integrations", label: "Calendar Integrations & Reminders" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`border-b-2 px-3.5 py-2 text-sm font-medium transition ${
              activeTab === tab.id
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "calendar" ? (
        <div className="grid gap-5 xl:grid-cols-[1fr_1.15fr]">
          {/* Left: Calendar / agenda list */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card/70 p-3">
              <Input
                placeholder="Search title or prospect..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 max-w-[200px] text-xs"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-8 rounded-md border bg-background px-2 text-xs"
              >
                <option value="all">All statuses</option>
                {MEETING_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="h-8 rounded-md border bg-background px-2 text-xs"
              >
                <option value="all">All types</option>
                {MEETING_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              <div className="ml-auto flex gap-1">
                {(["day", "week", "month", "agenda"] as const).map((m) => (
                  <Button
                    key={m}
                    variant={calendarMode === m ? "default" : "outline"}
                    size="sm"
                    className="h-7 px-2.5 text-[11px] capitalize"
                    onClick={() => setCalendarMode(m)}
                  >
                    {m}
                  </Button>
                ))}
              </div>
            </div>

            {calendarGrouped.length === 0 ? (
              <div className="rounded-xl border border-dashed bg-card/50 p-8 text-center">
                <CalendarDays className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
                <p className="text-sm font-medium">No meetings found</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Schedule your first meeting or share a public booking link.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {calendarGrouped.map(([day, rows]) => (
                  <div key={day} className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {day}
                    </p>
                    {rows.map((m) => {
                      const prospect = m.prospect_id
                        ? prospectMap.get(m.prospect_id)
                        : null;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setSelectedMeetingId(m.id);
                            setBriefingResult(null);
                            setSummaryResult(null);
                            setAiError(null);
                          }}
                          className={`w-full rounded-xl border p-3.5 text-left transition ${
                            selectedMeetingId === m.id
                              ? "border-primary bg-card shadow-sm"
                              : "bg-card/60 hover:bg-card"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-medium">{m.title}</p>
                              <p className="text-xs text-muted-foreground">
                                {prospect ? `${prospect.business_name} · ` : ""}
                                {new Date(m.start_at).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}{" "}
                                ({m.timezone})
                              </p>
                            </div>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${
                                STATUS_BADGE[m.status] ?? "bg-muted"
                              }`}
                            >
                              {m.status.replaceAll("_", " ")}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right: Meeting Detail, AI Prep, Agenda, Notes, Actions */}
          <div className="space-y-4">
            {!selectedMeeting ? (
              <div className="rounded-xl border border-dashed bg-card/50 p-10 text-center text-sm text-muted-foreground">
                Select a meeting to inspect details, AI briefing, agenda, notes, and post-meeting actions.
              </div>
            ) : (
              <div className="space-y-4 rounded-xl border bg-card/80 p-5 backdrop-blur">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{selectedMeeting.title}</h2>
                    <p className="text-xs text-muted-foreground">
                      {new Date(selectedMeeting.start_at).toLocaleString()} –{" "}
                      {new Date(selectedMeeting.end_at).toLocaleTimeString()} ·{" "}
                      {selectedMeeting.meeting_type.replaceAll("_", " ")}
                    </p>
                    {selectedMeeting.location_or_url ? (
                      <p className="mt-1 text-xs text-primary">
                        {selectedMeeting.location_or_url}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedMeeting.deal_id ? (
                      <Badge variant="secondary">Linked to Deal</Badge>
                    ) : selectedMeeting.prospect_id ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={actionBusy}
                        onClick={async () => {
                          setActionBusy(true);
                          const res = await convertMeetingToDealAction(selectedMeeting.id);
                          setFeedback(res.error ?? res.success ?? null);
                          setActionBusy(false);
                        }}
                      >
                        Convert to Deal
                      </Button>
                    ) : null}
                  </div>
                </div>

                {/* Lifecycle controls */}
                <div className="flex flex-wrap gap-1.5 border-y py-3">
                  {(["confirmed", "in_progress", "completed", "no_show", "cancelled"] as const).map(
                    (s) => (
                      <Button
                        key={s}
                        size="sm"
                        variant={selectedMeeting.status === s ? "default" : "outline"}
                        className="h-7 text-xs capitalize"
                        disabled={actionBusy}
                        onClick={async () => {
                          setActionBusy(true);
                          const res = await updateMeetingStatusAction(
                            selectedMeeting.id,
                            s,
                          );
                          setFeedback(res.error ?? res.success ?? null);
                          setActionBusy(false);
                        }}
                      >
                        {s.replaceAll("_", " ")}
                      </Button>
                    ),
                  )}
                </div>

                {/* AI Preparation */}
                <div className="space-y-2 rounded-lg border bg-background/60 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-sm font-medium">
                      <Bot className="h-4 w-4 text-primary" />
                      AI Meeting Preparation
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={aiLoading}
                      onClick={() => runAiPrep(selectedMeeting.id)}
                    >
                      {aiLoading ? "Generating..." : "Generate Briefing"}
                    </Button>
                  </div>
                  {!aiConfigured ? (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400">
                      AI provider is not configured in env. You can still manage agenda, notes, and outcomes manually.
                    </p>
                  ) : null}
                  {aiError ? (
                    <p className="text-xs text-destructive">{aiError}</p>
                  ) : null}
                  {activeBriefing ? (
                    <div className="space-y-2 text-xs">
                      <p>
                        <span className="font-medium">Prospect overview: </span>
                        {String(activeBriefing.prospectOverview ?? "")}
                      </p>
                      <p>
                        <span className="font-medium">Opportunity: </span>
                        {String(activeBriefing.potentialOpportunity ?? "")}
                      </p>
                      {Array.isArray(activeBriefing.verifiedFactsUsed) &&
                      activeBriefing.verifiedFactsUsed.length > 0 ? (
                        <div>
                          <span className="font-medium text-primary">Verified facts:</span>
                          <ul className="ml-4 list-disc">
                            {activeBriefing.verifiedFactsUsed.map((f, i) => (
                              <li key={i}>{String(f)}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                      {Array.isArray(activeBriefing.aiHypotheses) &&
                      activeBriefing.aiHypotheses.length > 0 ? (
                        <div>
                          <span className="font-medium text-amber-600 dark:text-amber-400">
                            AI hypotheses (verify on call):
                          </span>
                          <ul className="ml-4 list-disc">
                            {activeBriefing.aiHypotheses.map((h, i) => (
                              <li key={i}>{String(h)}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {/* Agenda builder */}
                <div className="space-y-2 rounded-lg border bg-background/60 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-sm font-medium">
                      <ListChecks className="h-4 w-4 text-primary" />
                      Meeting Agenda ({selectedAgenda.length} items)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={async () => {
                          const res = await seedStarterAgendaTemplatesAction();
                          setFeedback(res.error ?? res.success ?? null);
                        }}
                      >
                        Seed starter templates
                      </Button>
                      {agendaTemplates.map((tpl) => (
                        <Button
                          key={tpl.id}
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={async () => {
                            const res = await applyAgendaTemplateAction(
                              selectedMeeting.id,
                              tpl.id,
                            );
                            setFeedback(res.error ?? res.success ?? null);
                          }}
                        >
                          Apply: {tpl.name.split(" (")[0]}
                        </Button>
                      ))}
                    </div>
                  </div>
                  {selectedAgenda.length > 0 ? (
                    <ol className="space-y-1 text-xs">
                      {selectedAgenda.map((item, idx) => (
                        <li
                          key={item.id}
                          className="flex items-start justify-between gap-2 rounded border px-2.5 py-1.5"
                        >
                          <span>
                            <strong>{idx + 1}.</strong> {item.title}
                            {item.description ? (
                              <span className="text-muted-foreground">
                                {" "}
                                — {item.description}
                              </span>
                            ) : null}
                          </span>
                          <span className="shrink-0 text-muted-foreground">
                            {item.duration_minutes}m
                          </span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      No agenda applied yet.
                    </p>
                  )}
                </div>

                {/* Notes & outcomes */}
                <form action={notesAction} className="space-y-3 rounded-lg border bg-background/60 p-3.5">
                  <input type="hidden" name="meetingId" value={selectedMeeting.id} />
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-medium">Notes & Outcome</h3>
                    {selectedNotes?.discussion_summary ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        disabled={aiLoading}
                        onClick={() =>
                          runAiSummary(
                            selectedMeeting.id,
                            [
                              selectedNotes.discussion_summary,
                              selectedNotes.transcript_text,
                            ]
                              .filter(Boolean)
                              .join("\n\n"),
                          )
                        }
                      >
                        AI Summarize Notes
                      </Button>
                    ) : null}
                  </div>
                  {notesState.error ? (
                    <p className="text-xs text-destructive">{notesState.error}</p>
                  ) : null}
                  {notesState.success ? (
                    <p className="text-xs text-primary">{notesState.success}</p>
                  ) : null}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Outcome</Label>
                      <select
                        name="outcome"
                        defaultValue={selectedMeeting.outcome ?? ""}
                        className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                      >
                        <option value="">Select outcome</option>
                        {MEETING_OUTCOMES.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Next action</Label>
                      <Input
                        name="nextAction"
                        defaultValue={selectedMeeting.next_action ?? ""}
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Discussion summary</Label>
                    <Textarea
                      name="discussionSummary"
                      rows={3}
                      defaultValue={selectedNotes?.discussion_summary ?? ""}
                      className="text-xs"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Requirements</Label>
                      <Textarea
                        name="prospectRequirements"
                        rows={2}
                        defaultValue={selectedNotes?.prospect_requirements ?? ""}
                        className="text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Objections raised</Label>
                      <Textarea
                        name="objections"
                        rows={2}
                        defaultValue={selectedNotes?.objections ?? ""}
                        className="text-xs"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">
                      Transcript text (optional, consent required)
                    </Label>
                    <Textarea
                      name="transcriptText"
                      rows={2}
                      defaultValue={selectedNotes?.transcript_text ?? ""}
                      className="text-xs"
                    />
                    <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <input
                        type="checkbox"
                        name="recordingConsentConfirmed"
                        defaultChecked={selectedNotes?.recording_consent_confirmed ?? false}
                      />
                      Participant consent confirmed for any imported recording/transcript
                    </label>
                  </div>
                  <Button type="submit" size="sm" disabled={notesPending}>
                    {notesPending ? "Saving..." : "Save Notes & Outcome"}
                  </Button>
                </form>

                {activeSummary ? (
                  <div className="rounded-lg border bg-background/60 p-3.5 text-xs">
                    <p className="font-medium">AI Meeting Summary</p>
                    <p className="mt-1 text-muted-foreground">
                      {String(activeSummary.executiveSummary ?? "")}
                    </p>
                  </div>
                ) : null}

                {/* Post-meeting actions */}
                <div className="space-y-2 rounded-lg border bg-background/60 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium">Post-Meeting Actions</p>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={async () => {
                          const res = await createPostMeetingActionItemAction({
                            meetingId: selectedMeeting.id,
                            actionType: "thank_you_email",
                            title: `Thank-you email: ${selectedMeeting.title}`,
                          });
                          setFeedback(res.error ?? res.success ?? null);
                        }}
                      >
                        + Thank-you email draft
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={async () => {
                          const res = await createPostMeetingActionItemAction({
                            meetingId: selectedMeeting.id,
                            actionType: "follow_up_task",
                            title: `Follow up after ${selectedMeeting.title}`,
                          });
                          setFeedback(res.error ?? res.success ?? null);
                        }}
                      >
                        + Follow-up task
                      </Button>
                    </div>
                  </div>
                  {selectedActions.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No post-meeting actions queued. Outbound drafts always go through Step 14 human approval.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {selectedActions.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-xs"
                        >
                          <span>
                            {item.title}{" "}
                            <Badge variant="outline" className="ml-1 text-[10px]">
                              {item.status.replaceAll("_", " ")}
                            </Badge>
                          </span>
                          {item.status === "pending_review" ? (
                            <Button
                              size="sm"
                              className="h-6 text-[11px]"
                              onClick={async () => {
                                const res = await approveMeetingActionItemAction(item.id);
                                setFeedback(res.error ?? res.success ?? null);
                              }}
                            >
                              Approve & Execute
                            </Button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {activeTab === "new" ? (
        <form
          action={createAction}
          className="mx-auto max-w-2xl space-y-4 rounded-xl border bg-card/80 p-6"
        >
          <h2 className="text-lg font-semibold">Schedule a New Meeting</h2>
          {createState.error ? (
            <p className="rounded border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {createState.error}
            </p>
          ) : null}
          {createState.success ? (
            <p className="rounded border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-primary">
              {createState.success}
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="title">Meeting title *</Label>
              <Input id="title" name="title" required placeholder="Discovery call with Apex Solar" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="prospectId">Prospect</Label>
              <select
                id="prospectId"
                name="prospectId"
                defaultValue={initialProspectId ?? ""}
                className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="">None / internal</option>
                {prospects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.business_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contactId">Contact</Label>
              <select
                id="contactId"
                name="contactId"
                className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="">Select contact</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="meetingType">Meeting type</Label>
              <select
                id="meetingType"
                name="meetingType"
                defaultValue="discovery"
                className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                {MEETING_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="assignedSalesperson">Assigned salesperson</Label>
              <select
                id="assignedSalesperson"
                name="assignedSalesperson"
                className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="">Assign to me</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.role} ({m.user_id.slice(0, 8)})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="startAt">Start *</Label>
              <Input id="startAt" name="startAt" type="datetime-local" defaultValue={defaultStart} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="endAt">End *</Label>
              <Input id="endAt" name="endAt" type="datetime-local" defaultValue={defaultEnd} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="meetingProvider">Provider</Label>
              <select
                id="meetingProvider"
                name="meetingProvider"
                defaultValue="internal"
                className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                {MEETING_PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="timezone">Time zone</Label>
              <Input id="timezone" name="timezone" defaultValue="Asia/Kolkata" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="locationOrUrl">Meeting link / location</Label>
              <Input id="locationOrUrl" name="locationOrUrl" placeholder="https://meet.google.com/..." />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="objective">Objective</Label>
              <Textarea id="objective" name="objective" rows={2} placeholder="What success looks like for this meeting" />
            </div>
          </div>
          <Button type="submit" disabled={createPending}>
            {createPending ? "Scheduling..." : "Create Meeting"}
          </Button>
        </form>
      ) : null}

      {activeTab === "booking" ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            <form action={linkAction} className="space-y-3 rounded-xl border bg-card/80 p-5">
              <h2 className="text-base font-semibold">Create Public Booking Link</h2>
              {linkState.error ? <p className="text-xs text-destructive">{linkState.error}</p> : null}
              {linkState.success ? <p className="text-xs text-primary">{linkState.success}</p> : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">Slug *</Label>
                  <Input name="slug" placeholder="emerald-discovery" required className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Title *</Label>
                  <Input name="title" placeholder="30-Min Discovery Call" required className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Duration (min)</Label>
                  <Input name="durationMinutes" type="number" defaultValue={30} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Buffer after (min)</Label>
                  <Input name="bufferAfterMinutes" type="number" defaultValue={10} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Work start</Label>
                  <Input name="workStartTime" type="time" defaultValue="09:30" className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Work end</Label>
                  <Input name="workEndTime" type="time" defaultValue="18:00" className="h-8 text-xs" />
                </div>
              </div>
              <Button type="submit" size="sm" disabled={linkPending}>
                {linkPending ? "Creating..." : "Create Booking Link"}
              </Button>
            </form>

            <div className="space-y-2 rounded-xl border bg-card/80 p-5">
              <h3 className="text-sm font-semibold">Active Booking Links</h3>
              {bookingLinks.length === 0 ? (
                <p className="text-xs text-muted-foreground">No booking links yet.</p>
              ) : (
                bookingLinks.map((link) => (
                  <div
                    key={link.id}
                    className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-medium">{link.title}</p>
                      <p className="text-muted-foreground">
                        /book/{link.slug} · {link.duration_minutes} min · {link.timezone}
                      </p>
                    </div>
                    <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                      <Link href={`/book/${link.slug}`} target="_blank">
                        Open <ExternalLink className="ml-1 h-3 w-3" />
                      </Link>
                    </Button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="space-y-2 rounded-xl border bg-card/80 p-5">
            <h3 className="text-base font-semibold">Public Booking Requests</h3>
            {bookingRequests.length === 0 ? (
              <p className="text-xs text-muted-foreground">No booking requests received yet.</p>
            ) : (
              <div className="space-y-2">
                {bookingRequests.map((req) => (
                  <div key={req.id} className="space-y-2 rounded-lg border p-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">
                          {req.business_name} — {req.prospect_name}
                        </p>
                        <p className="text-muted-foreground">
                          {req.email} · {new Date(req.requested_start_at).toLocaleString()}
                        </p>
                      </div>
                      <Badge variant="outline" className="capitalize">
                        {req.status}
                      </Badge>
                    </div>
                    {req.status === "pending" ? (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          className="h-7 text-xs"
                          onClick={async () => {
                            const res = await confirmBookingRequestAction(req.id);
                            setFeedback(res.error ?? res.success ?? null);
                          }}
                        >
                          <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                          Confirm
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={async () => {
                            const res = await declineBookingRequestAction(req.id);
                            setFeedback(res.error ?? res.success ?? null);
                          }}
                        >
                          Decline
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {activeTab === "availability" ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <form action={availAction} className="space-y-3 rounded-xl border bg-card/80 p-5">
            <h2 className="text-base font-semibold">Add Availability Rule</h2>
            {availState.error ? <p className="text-xs text-destructive">{availState.error}</p> : null}
            {availState.success ? <p className="text-xs text-primary">{availState.success}</p> : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Rule type</Label>
                <select name="ruleType" defaultValue="weekly" className="h-8 w-full rounded-md border bg-background px-2 text-xs">
                  <option value="weekly">Weekly working hours</option>
                  <option value="break">Daily/weekly break</option>
                  <option value="holiday">Holiday</option>
                  <option value="time_off">Time off</option>
                  <option value="blocked_slot">Blocked slot</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Day of week (weekly/break)</Label>
                <select name="dayOfWeek" defaultValue="1" className="h-8 w-full rounded-md border bg-background px-2 text-xs">
                  {WEEKDAYS.map((d, idx) => (
                    <option key={d} value={idx}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Specific date (holiday/off)</Label>
                <Input name="specificDate" type="date" className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Label</Label>
                <Input name="label" placeholder="Lunch / Festival holiday" className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Start time</Label>
                <Input name="startTime" type="time" defaultValue="09:30" className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">End time</Label>
                <Input name="endTime" type="time" defaultValue="18:00" className="h-8 text-xs" />
              </div>
            </div>
            <Button type="submit" size="sm" disabled={availPending}>
              {availPending ? "Saving..." : "Add Rule"}
            </Button>
          </form>

          <div className="space-y-2 rounded-xl border bg-card/80 p-5">
            <h3 className="text-base font-semibold">Configured Rules</h3>
            {availabilityRules.length === 0 ? (
              <p className="text-xs text-muted-foreground">No availability rules configured yet.</p>
            ) : (
              availabilityRules.map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-medium capitalize">
                      {rule.rule_type.replaceAll("_", " ")}
                      {rule.label ? ` — ${rule.label}` : ""}
                    </p>
                    <p className="text-muted-foreground">
                      {rule.day_of_week !== null ? WEEKDAYS[rule.day_of_week] : ""}
                      {rule.specific_date ? ` ${rule.specific_date}` : ""}
                      {rule.start_time && rule.end_time
                        ? ` · ${rule.start_time.slice(0, 5)}–${rule.end_time.slice(0, 5)}`
                        : ""}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                    onClick={async () => {
                      const res = await deleteAvailabilityRuleAction(rule.id);
                      setFeedback(res.error ?? res.success ?? null);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}

      {activeTab === "integrations" ? (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {calendarProviders.map((provider) => (
              <div
                key={provider.provider}
                className="rounded-xl border bg-card/80 p-5 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">{provider.displayName}</h3>
                  <Badge variant={provider.configured ? "default" : "secondary"}>
                    {provider.connectionStatus.replaceAll("_", " ")}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">{provider.notes}</p>
                {provider.missingEnvVars.length > 0 ? (
                  <p className="text-[11px] font-mono text-amber-600 dark:text-amber-400">
                    Missing: {provider.missingEnvVars.join(", ")}
                  </p>
                ) : null}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card/80 p-5">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <BellRing className="h-4 w-4 text-primary" />
                Meeting Reminders Scheduler
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Server-side endpoint: <code>POST /api/meetings/reminders</code> (cron bearer secret or manual manager trigger).
              </p>
            </div>
            {canManageReminders ? (
              <Button
                size="sm"
                variant="outline"
                disabled={actionBusy}
                onClick={async () => {
                  setActionBusy(true);
                  const res = await processMeetingRemindersNowAction();
                  setFeedback(res.error ?? res.success ?? null);
                  setActionBusy(false);
                }}
              >
                Run Due Reminders Now
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
