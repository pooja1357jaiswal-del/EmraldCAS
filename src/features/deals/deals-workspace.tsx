"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import {
  Bot,
  BriefcaseBusiness,
  FileText,
  Handshake,
  Plus,
  Table2,
  Trophy,
  XCircle,
} from "lucide-react";
import {
  addDealNoteAction,
  addNegotiationRecordAction,
  closeDealLostAction,
  closeDealWonAction,
  moveDealStageAction,
  saveDealAction,
  seedDefaultPipelineStagesAction,
  type DealActionState,
} from "@/app/(dashboard)/deal-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  computeForecastByCurrency,
  computeWeightedDealValue,
  formatCurrency,
} from "@/lib/deals/money";
import {
  DEAL_LOSS_REASONS,
  NEGOTIATION_TOPICS,
  SUPPORTED_CURRENCIES,
} from "@/lib/deals/types";
import type {
  DealNoteRow,
  DealRow,
  DealStageHistoryRow,
  NegotiationRow,
  PipelineStageRow,
  ProposalRow,
  ServiceOption,
} from "./types";

export function DealsWorkspace({
  businessUnitName,
  stages,
  deals,
  history,
  notes,
  negotiations,
  proposals,
  prospects,
  services,
  members,
  aiConfigured,
  initialProspectId,
  canManageStages,
}: {
  businessUnitName: string;
  stages: PipelineStageRow[];
  deals: DealRow[];
  history: DealStageHistoryRow[];
  notes: DealNoteRow[];
  negotiations: NegotiationRow[];
  proposals: ProposalRow[];
  prospects: Array<{ id: string; business_name: string }>;
  services: ServiceOption[];
  members: Array<{ user_id: string; role: string }>;
  aiConfigured: boolean;
  initialProspectId?: string;
  canManageStages: boolean;
}) {
  const [viewMode, setViewMode] = useState<"kanban" | "table" | "new">(
    initialProspectId ? "new" : "kanban",
  );
  const [selectedDealId, setSelectedDealId] = useState<string | null>(
    deals[0]?.id ?? null,
  );
  const [detailTab, setDetailTab] = useState("overview");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [noteBody, setNoteBody] = useState("");
  const [negAssist, setNegAssist] = useState<Record<string, string> | null>(null);
  const [aiIntel, setAiIntel] = useState<Record<string, unknown> | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const [saveState, saveAction, savePending] = useActionState<
    DealActionState,
    FormData
  >(saveDealAction, {});
  const [wonState, wonAction, wonPending] = useActionState<
    DealActionState,
    FormData
  >(closeDealWonAction, {});
  const [lostState, lostAction, lostPending] = useActionState<
    DealActionState,
    FormData
  >(closeDealLostAction, {});
  const [negState, negAction, negPending] = useActionState<
    DealActionState,
    FormData
  >(addNegotiationRecordAction, {});

  const prospectMap = useMemo(
    () => new Map(prospects.map((p) => [p.id, p.business_name])),
    [prospects],
  );
  const stageMap = useMemo(
    () => new Map(stages.map((s) => [s.id, s])),
    [stages],
  );
  const forecasts = useMemo(() => computeForecastByCurrency(deals), [deals]);

  const selectedDeal = deals.find((d) => d.id === selectedDealId) ?? null;
  const dealProposals = selectedDeal
    ? proposals.filter((p) => p.deal_id === selectedDeal.id)
    : [];
  const dealNegs = selectedDeal
    ? negotiations.filter((n) => n.deal_id === selectedDeal.id)
    : [];
  const dealNotes = selectedDeal
    ? notes.filter((n) => n.deal_id === selectedDeal.id)
    : [];
  const dealHistory = selectedDeal
    ? history.filter((h) => h.deal_id === selectedDeal.id)
    : [];

  const activeIntel =
    aiIntel ?? (selectedDeal?.ai_intelligence as Record<string, unknown> | null);

  async function runDealIntel(dealId: string) {
    setBusy(true);
    setAiError(null);
    try {
      const res = await fetch("/api/deals/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dealId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Intelligence failed.");
      setAiIntel(json.intelligence);
      setFeedback("AI Deal Intelligence estimate updated.");
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function runNegAssist(topic: string, objection: string, dealTitle: string) {
    setBusy(true);
    setAiError(null);
    try {
      const res = await fetch("/api/negotiations/assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, prospectObjection: objection, dealTitle }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Negotiation assist failed.");
      setNegAssist(json.strategy);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Deal Pipeline & Negotiations
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {businessUnitName} · Opportunities, currency-safe forecasting, proposals, and negotiation history.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {stages.length === 0 && canManageStages ? (
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                const res = await seedDefaultPipelineStagesAction();
                setFeedback(res.error ?? res.success ?? null);
              }}
            >
              Initialize 9 Default Stages
            </Button>
          ) : null}
          <Button asChild size="sm" variant="outline">
            <Link href="/proposals">
              <FileText className="mr-1.5 h-4 w-4" />
              Proposals ({proposals.length})
            </Link>
          </Button>
          <Button
            size="sm"
            variant={viewMode === "kanban" ? "default" : "outline"}
            onClick={() => setViewMode("kanban")}
          >
            <BriefcaseBusiness className="mr-1.5 h-4 w-4" />
            Kanban
          </Button>
          <Button
            size="sm"
            variant={viewMode === "table" ? "default" : "outline"}
            onClick={() => setViewMode("table")}
          >
            <Table2 className="mr-1.5 h-4 w-4" />
            Table
          </Button>
          <Button size="sm" onClick={() => setViewMode("new")}>
            <Plus className="mr-1.5 h-4 w-4" />
            New Deal
          </Button>
        </div>
      </div>

      {/* Currency-isolated forecasting strip */}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {forecasts.length === 0 ? (
          <div className="rounded-xl border bg-card/70 p-4 text-xs text-muted-foreground">
            No deals yet. Create an opportunity to view real-time forecasting grouped by currency.
          </div>
        ) : (
          forecasts.map((b) => (
            <div
              key={b.currency}
              className="rounded-xl border bg-card/70 p-4 backdrop-blur"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {b.currency} Pipeline
                </span>
                <Badge variant="outline">Win rate: {b.winRatePercent}%</Badge>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                <div>
                  <p className="text-muted-foreground">Open value</p>
                  <p className="font-semibold">
                    {formatCurrency(b.totalPipelineValue, b.currency)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Weighted</p>
                  <p className="font-semibold">
                    {formatCurrency(b.weightedPipelineValue, b.currency)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Won ({b.wonCount})</p>
                  <p className="font-semibold">
                    {formatCurrency(b.wonValue, b.currency)}
                  </p>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {feedback ? (
        <div className="flex items-center justify-between rounded-lg border bg-card px-4 py-2 text-xs">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-muted-foreground">
            Dismiss
          </button>
        </div>
      ) : null}

      {viewMode === "new" ? (
        <form action={saveAction} className="mx-auto max-w-2xl space-y-4 rounded-xl border bg-card/80 p-6">
          <h2 className="text-lg font-semibold">Create New Deal</h2>
          {saveState.error ? <p className="text-xs text-destructive">{saveState.error}</p> : null}
          {saveState.success ? <p className="text-xs text-primary">{saveState.success}</p> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label className="text-xs">Deal title *</Label>
              <Input name="title" required placeholder="AI Automation Rollout — Apex" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Prospect *</Label>
              <select
                name="prospectId"
                required
                defaultValue={initialProspectId ?? ""}
                className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="">Select prospect</option>
                {prospects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.business_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Pipeline stage *</Label>
              <select
                name="pipelineStageId"
                required
                className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Estimated value</Label>
              <Input name="estimatedValue" type="number" step="0.01" defaultValue="0" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Currency</Label>
              <select
                name="currency"
                defaultValue="INR"
                className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Probability (%)</Label>
              <Input name="probability" type="number" min={0} max={100} defaultValue={25} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Expected close date</Label>
              <Input name="expectedCloseDate" type="date" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Primary service</Label>
              <select
                name="serviceId"
                className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="">None</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Assigned salesperson</Label>
              <select
                name="assignedTo"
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
            <div className="space-y-1 sm:col-span-2">
              <Label className="text-xs">Next action</Label>
              <Input name="nextAction" placeholder="Share tailored proposal after discovery" />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label className="text-xs">Internal notes</Label>
              <Textarea name="notes" rows={2} />
            </div>
          </div>
          <Button type="submit" disabled={savePending || stages.length === 0}>
            {savePending ? "Creating..." : "Create Deal"}
          </Button>
        </form>
      ) : null}

      {viewMode === "kanban" ? (
        <div className="overflow-x-auto pb-2">
          <div className="flex min-w-max gap-3">
            {stages.map((stage) => {
              const stageDeals = deals.filter((d) => d.pipeline_stage_id === stage.id);
              return (
                <div
                  key={stage.id}
                  className="w-64 shrink-0 space-y-2 rounded-xl border bg-muted/30 p-3"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold">{stage.name}</p>
                    <Badge variant="secondary" className="text-[10px]">
                      {stageDeals.length}
                    </Badge>
                  </div>
                  <div className="space-y-2">
                    {stageDeals.map((deal) => (
                      <button
                        key={deal.id}
                        type="button"
                        onClick={() => {
                          setSelectedDealId(deal.id);
                          setAiIntel(null);
                          setAiError(null);
                        }}
                        className={`w-full rounded-lg border bg-card p-3 text-left transition ${
                          selectedDealId === deal.id ? "border-primary shadow-sm" : "hover:border-primary/40"
                        }`}
                      >
                        <p className="text-xs font-medium">{deal.title}</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {prospectMap.get(deal.prospect_id) ?? "Prospect"}
                        </p>
                        <p className="mt-2 text-xs font-semibold">
                          {formatCurrency(deal.estimated_value ?? 0, deal.currency)}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          Prob: {deal.probability}% · Weighted:{" "}
                          {formatCurrency(
                            computeWeightedDealValue(deal.estimated_value, deal.probability),
                            deal.currency,
                          )}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {viewMode === "table" ? (
        <div className="overflow-x-auto rounded-xl border bg-card/80">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5">Deal</th>
                <th className="px-4 py-2.5">Prospect</th>
                <th className="px-4 py-2.5">Stage</th>
                <th className="px-4 py-2.5">Value</th>
                <th className="px-4 py-2.5">Prob</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {deals.map((deal) => (
                <tr
                  key={deal.id}
                  onClick={() => setSelectedDealId(deal.id)}
                  className="cursor-pointer hover:bg-muted/30"
                >
                  <td className="px-4 py-2.5 font-medium">{deal.title}</td>
                  <td className="px-4 py-2.5">{prospectMap.get(deal.prospect_id) ?? "—"}</td>
                  <td className="px-4 py-2.5">{stageMap.get(deal.pipeline_stage_id)?.name ?? "—"}</td>
                  <td className="px-4 py-2.5">{formatCurrency(deal.estimated_value ?? 0, deal.currency)}</td>
                  <td className="px-4 py-2.5">{deal.probability}%</td>
                  <td className="px-4 py-2.5 capitalize">{deal.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {/* Selected Deal Workspace */}
      {selectedDeal && viewMode !== "new" ? (
        <div className="space-y-4 rounded-xl border bg-card/80 p-5 backdrop-blur">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">{selectedDeal.title}</h2>
              <p className="text-xs text-muted-foreground">
                {prospectMap.get(selectedDeal.prospect_id)} ·{" "}
                {formatCurrency(selectedDeal.estimated_value ?? 0, selectedDeal.currency)} ·
                Weighted:{" "}
                {formatCurrency(
                  computeWeightedDealValue(selectedDeal.estimated_value, selectedDeal.probability),
                  selectedDeal.currency,
                )}{" "}
                ({selectedDeal.probability}%)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedDeal.pipeline_stage_id}
                onChange={async (e) => {
                  const res = await moveDealStageAction(selectedDeal.id, e.target.value);
                  setFeedback(res.error ?? res.success ?? null);
                }}
                className="h-8 rounded-md border bg-background px-2 text-xs"
              >
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    Stage: {s.name}
                  </option>
                ))}
              </select>
              <Button asChild size="sm" variant="outline">
                <Link href={`/proposals?dealId=${selectedDeal.id}`}>
                  + Create Proposal
                </Link>
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1 border-b">
            {["overview", "proposals", "negotiations", "intelligence", "close", "notes", "history"].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setDetailTab(t)}
                className={`border-b-2 px-3 py-1.5 text-xs font-medium capitalize ${
                  detailTab === t
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {detailTab === "overview" ? (
            <div className="grid gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-lg border p-3">
                <p className="font-medium">Commercial Details</p>
                <p className="mt-1 text-muted-foreground">Status: {selectedDeal.status}</p>
                <p className="text-muted-foreground">Budget: {selectedDeal.budget_info || "Not captured"}</p>
                <p className="text-muted-foreground">Decision maker: {selectedDeal.decision_maker_info || "Not captured"}</p>
                <p className="text-muted-foreground">Competitors: {selectedDeal.competitors || "None recorded"}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="font-medium">Linked Records</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                    <Link href={`/crm/prospects/${selectedDeal.prospect_id}`}>Prospect CRM</Link>
                  </Button>
                  <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                    <Link href={`/meetings?prospectId=${selectedDeal.prospect_id}`}>Meetings</Link>
                  </Button>
                  <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                    <Link href={`/conversations?prospectId=${selectedDeal.prospect_id}`}>Conversations</Link>
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {detailTab === "proposals" ? (
            <div className="space-y-2 text-xs">
              {dealProposals.length === 0 ? (
                <p className="text-muted-foreground">No proposals created for this deal yet.</p>
              ) : (
                dealProposals.map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded-lg border px-3 py-2">
                    <div>
                      <p className="font-medium">{p.title} (v{p.current_version_number})</p>
                      <p className="text-muted-foreground">
                        One-time: {formatCurrency(p.one_time_total, p.currency)} · Monthly: {formatCurrency(p.monthly_recurring_total, p.currency)}
                      </p>
                    </div>
                    <Badge variant="outline" className="capitalize">{p.status.replaceAll("_", " ")}</Badge>
                  </div>
                ))
              )}
            </div>
          ) : null}

          {detailTab === "negotiations" ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <form action={negAction} className="space-y-2 rounded-lg border p-3.5 text-xs">
                <input type="hidden" name="dealId" value={selectedDeal.id} />
                <input type="hidden" name="currency" value={selectedDeal.currency} />
                <p className="flex items-center gap-1.5 font-semibold">
                  <Handshake className="h-4 w-4 text-primary" /> Record Negotiation Event
                </p>
                {negState.error ? <p className="text-destructive">{negState.error}</p> : null}
                {negState.success ? <p className="text-primary">{negState.success}</p> : null}
                <select name="topic" className="h-8 w-full rounded-md border bg-background px-2">
                  {NEGOTIATION_TOPICS.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <Textarea name="prospectObjection" rows={2} placeholder="What did the prospect raise?" />
                <div className="grid grid-cols-2 gap-2">
                  <Input name="requestedPrice" type="number" step="0.01" placeholder="Requested price" className="h-8" />
                  <Input name="proposedDiscountPercent" type="number" step="0.1" placeholder="Proposed discount %" className="h-8" />
                </div>
                <Textarea name="salespersonResponse" rows={2} placeholder="Your response / strategy" />
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" size="sm" disabled={negPending}>Save Event</Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy || !aiConfigured}
                    onClick={() =>
                      runNegAssist(
                        "Price objection",
                        "Prospect asked for a discount on implementation fees.",
                        selectedDeal.title,
                      )
                    }
                  >
                    <Bot className="mr-1 h-3.5 w-3.5" /> AI Negotiation Tip
                  </Button>
                </div>
                {negAssist ? (
                  <div className="mt-2 rounded border bg-muted/40 p-2.5">
                    <p className="font-medium">AI Strategy (does not approve discounts):</p>
                    <p>{negAssist.suggestedStrategy}</p>
                    <p className="mt-1 text-muted-foreground">{negAssist.recommendedResponse}</p>
                  </div>
                ) : null}
              </form>
              <div className="space-y-2 text-xs">
                {dealNegs.length === 0 ? (
                  <p className="text-muted-foreground">No negotiation records yet.</p>
                ) : (
                  dealNegs.map((n) => (
                    <div key={n.id} className="rounded-lg border p-3">
                      <p className="font-medium">{n.topic}</p>
                      {n.prospect_objection ? <p className="text-muted-foreground">{n.prospect_objection}</p> : null}
                      {n.proposed_discount_percent != null ? (
                        <p className="mt-1 text-[11px]">Proposed discount: {n.proposed_discount_percent}%</p>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}

          {detailTab === "intelligence" ? (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-medium">AI Deal Intelligence (Estimate Only — never overwrites manual probability)</p>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => runDealIntel(selectedDeal.id)}>
                  <Bot className="mr-1.5 h-3.5 w-3.5" /> Run Analysis
                </Button>
              </div>
              {aiError ? <p className="text-destructive">{aiError}</p> : null}
              {activeIntel ? (
                <div className="rounded-lg border p-3.5 space-y-1.5">
                  <p>
                    <strong>Health:</strong> {String(activeIntel.dealHealth ?? "—")} ·{" "}
                    <strong>Estimated Win Probability:</strong> {String(activeIntel.estimatedWinProbability ?? "—")}%
                  </p>
                  <p><strong>Recommended Next Action:</strong> {String(activeIntel.recommendedNextAction ?? "")}</p>
                  <p className="text-muted-foreground">{String(activeIntel.reasoning ?? "")}</p>
                </div>
              ) : (
                <p className="text-muted-foreground">No AI assessment generated yet.</p>
              )}
            </div>
          ) : null}

          {detailTab === "close" ? (
            <div className="grid gap-4 md:grid-cols-2 text-xs">
              <form action={wonAction} className="space-y-2 rounded-lg border p-4">
                <input type="hidden" name="dealId" value={selectedDeal.id} />
                <p className="flex items-center gap-1.5 font-semibold">
                  <Trophy className="h-4 w-4 text-primary" /> Mark Closed Won
                </p>
                {wonState.error ? <p className="text-destructive">{wonState.error}</p> : null}
                {wonState.success ? <p className="text-primary">{wonState.success}</p> : null}
                <Label className="text-xs">Final agreed value ({selectedDeal.currency})</Label>
                <Input name="finalAgreedValue" type="number" step="0.01" defaultValue={selectedDeal.estimated_value ?? 0} required />
                <Label className="text-xs">Closing date</Label>
                <Input name="actualCloseDate" type="date" />
                <Button type="submit" size="sm" disabled={wonPending}>Confirm Closed Won</Button>
              </form>

              <form action={lostAction} className="space-y-2 rounded-lg border p-4">
                <input type="hidden" name="dealId" value={selectedDeal.id} />
                <p className="flex items-center gap-1.5 font-semibold">
                  <XCircle className="h-4 w-4 text-destructive" /> Mark Closed Lost
                </p>
                {lostState.error ? <p className="text-destructive">{lostState.error}</p> : null}
                {lostState.success ? <p className="text-primary">{lostState.success}</p> : null}
                <Label className="text-xs">Loss reason *</Label>
                <select name="lossReason" className="h-8 w-full rounded-md border bg-background px-2">
                  {DEAL_LOSS_REASONS.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
                <Input name="lossCompetitor" placeholder="Competitor (optional)" className="h-8" />
                <Textarea name="lossNotes" rows={2} placeholder="Loss notes" />
                <Button type="submit" size="sm" variant="outline" disabled={lostPending}>Confirm Closed Lost</Button>
              </form>
            </div>
          ) : null}

          {detailTab === "notes" ? (
            <div className="space-y-3 text-xs">
              <div className="flex gap-2">
                <Input
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder="Add an internal deal note..."
                  className="h-8 text-xs"
                />
                <Button
                  size="sm"
                  onClick={async () => {
                    const res = await addDealNoteAction(selectedDeal.id, noteBody);
                    setFeedback(res.error ?? res.success ?? null);
                    if (res.success) setNoteBody("");
                  }}
                >
                  Save
                </Button>
              </div>
              {dealNotes.map((n) => (
                <div key={n.id} className="rounded border p-2.5">
                  <p>{n.body}</p>
                  <p className="mt-1 text-[10px] text-muted-foreground">{new Date(n.created_at).toLocaleString()}</p>
                </div>
              ))}
            </div>
          ) : null}

          {detailTab === "history" ? (
            <div className="space-y-1.5 text-xs">
              {dealHistory.map((h) => (
                <div key={h.id} className="flex items-center justify-between rounded border px-3 py-1.5">
                  <span>
                    {h.from_stage_id ? `${stageMap.get(h.from_stage_id)?.name ?? "Stage"} → ` : ""}
                    <strong>{stageMap.get(h.to_stage_id)?.name ?? "Stage"}</strong>
                    {h.note ? ` — ${h.note}` : ""}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    {new Date(h.changed_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
