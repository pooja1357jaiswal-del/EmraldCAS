"use client";

import { useActionState, useMemo, useState } from "react";
import { Bot, CheckCircle2, Copy, Plus, Printer, Trash2 } from "lucide-react";
import {
  approveProposalAction,
  createProposalAction,
  createProposalShareLinkAction,
  decideDiscountApprovalAction,
  saveDiscountPolicyAction,
  type DealActionState,
} from "@/app/(dashboard)/deal-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { computeProposalTotals, formatCurrency, type BillingCycle } from "@/lib/deals/money";
import { SUPPORTED_CURRENCIES } from "@/lib/deals/types";
import type { DealRow, DiscountApprovalRow, ProposalRow, ServiceOption } from "./types";

type DraftItem = {
  serviceId: string;
  title: string;
  description: string;
  billingCycle: BillingCycle;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  taxRatePercent: number;
};

export function ProposalBuilderWorkspace({
  deals,
  proposals,
  services,
  discountApprovals,
  aiConfigured,
  initialDealId,
  canApprove,
  canEditPolicy,
}: {
  deals: DealRow[];
  proposals: ProposalRow[];
  services: ServiceOption[];
  discountApprovals: DiscountApprovalRow[];
  aiConfigured: boolean;
  initialDealId?: string;
  canApprove: boolean;
  canEditPolicy: boolean;
}) {
  const [dealId, setDealId] = useState(initialDealId || deals[0]?.id || "");
  const [title, setTitle] = useState("");
  const [currency, setCurrency] = useState<(typeof SUPPORTED_CURRENCIES)[number]>("INR");
  const [executiveSummary, setExecutiveSummary] = useState("");
  const [scopeOfWork, setScopeOfWork] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("50% upfront on approval, 50% on delivery.");
  const [terms, setTerms] = useState("Subject to final scope sign-off. Proposed outcomes are estimates, not guarantees.");
  const [items, setItems] = useState<DraftItem[]>([
    {
      serviceId: "",
      title: "",
      description: "",
      billingCycle: "one_time",
      quantity: 1,
      unitPrice: 0,
      discountPercent: 0,
      taxRatePercent: 18,
    },
  ]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [policyState, policyAction, policyPending] = useActionState<DealActionState, FormData>(
    saveDiscountPolicyAction,
    {},
  );

  const totals = useMemo(() => computeProposalTotals(items), [items]);

  async function handleGenerateAiDraft() {
    if (!dealId) {
      setFeedback("Select a deal first.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/proposals/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dealId,
          selectedServiceNames: items.map((i) => i.title).filter(Boolean),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "AI draft failed.");
      setExecutiveSummary(String(json.content?.executiveSummary ?? ""));
      setScopeOfWork(String(json.content?.scopeOfWork ?? ""));
      setFeedback("AI proposal draft populated (labelled as draft — review before approving).");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "AI draft failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveProposal() {
    setBusy(true);
    const res = await createProposalAction({
      dealId,
      title: title || "Sales Proposal",
      currency,
      executiveSummary,
      scopeOfWork,
      paymentTerms,
      termsAndConditions: terms,
      items,
    });
    setFeedback(res.error ?? res.success ?? null);
    setBusy(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Proposal Builder & Approvals</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Decimal-safe pricing (one-time, monthly, annual separated), immutable versions, and secure share links.
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="mr-1.5 h-4 w-4" /> Export / Print PDF
          </Button>
          <Button size="sm" variant="outline" disabled={busy || !aiConfigured} onClick={handleGenerateAiDraft}>
            <Bot className="mr-1.5 h-4 w-4" /> Generate Draft with AI
          </Button>
        </div>
      </div>

      {feedback ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-4 py-2 text-xs">
          <span>{feedback}</span>
          {shareUrl ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => navigator.clipboard.writeText(`${window.location.origin}${shareUrl}`)}
            >
              <Copy className="mr-1 h-3 w-3" /> Copy Share Link: {shareUrl}
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Proposal Composer */}
      <div className="space-y-4 rounded-xl border bg-card/80 p-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label className="text-xs">Deal *</Label>
            <select
              value={dealId}
              onChange={(e) => setDealId(e.target.value)}
              className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
            >
              {deals.map((d) => (
                <option key={d.id} value={d.id}>{d.title}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Proposal title *</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Implementation Proposal" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Currency</Label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as (typeof SUPPORTED_CURRENCIES)[number])}
              className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
            >
              {SUPPORTED_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs">Executive summary</Label>
            <Textarea value={executiveSummary} onChange={(e) => setExecutiveSummary(e.target.value)} rows={3} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Scope of work</Label>
            <Textarea value={scopeOfWork} onChange={(e) => setScopeOfWork(e.target.value)} rows={3} />
          </div>
        </div>

        {/* Line items */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-semibold">Line Items</Label>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() =>
                setItems((prev) => [
                  ...prev,
                  {
                    serviceId: "",
                    title: "",
                    description: "",
                    billingCycle: "one_time",
                    quantity: 1,
                    unitPrice: 0,
                    discountPercent: 0,
                    taxRatePercent: 18,
                  },
                ])
              }
            >
              <Plus className="mr-1 h-3 w-3" /> Add Item
            </Button>
          </div>
          {items.map((item, idx) => (
            <div key={idx} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-7">
              <select
                value={item.serviceId}
                onChange={(e) => {
                  const svc = services.find((s) => s.id === e.target.value);
                  setItems((prev) =>
                    prev.map((row, i) =>
                      i === idx
                        ? {
                            ...row,
                            serviceId: e.target.value,
                            title: svc ? svc.name : row.title,
                            unitPrice: svc
                              ? Number(svc.one_time_fee || svc.starting_price || 0)
                              : row.unitPrice,
                            taxRatePercent: svc ? Number(svc.tax_rate_percent ?? 18) : row.taxRatePercent,
                          }
                        : row,
                    ),
                  );
                }}
                className="h-8 rounded-md border bg-background px-2 text-xs"
              >
                <option value="">Custom item</option>
                {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <Input
                placeholder="Item title"
                value={item.title}
                onChange={(e) =>
                  setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r)))
                }
                className="h-8 text-xs sm:col-span-2"
              />
              <select
                value={item.billingCycle}
                onChange={(e) =>
                  setItems((prev) =>
                    prev.map((r, i) => (i === idx ? { ...r, billingCycle: e.target.value as BillingCycle } : r)),
                  )
                }
                className="h-8 rounded-md border bg-background px-2 text-xs"
              >
                <option value="one_time">One-time</option>
                <option value="monthly">Monthly</option>
                <option value="annual">Annual</option>
              </select>
              <Input
                type="number"
                step="0.01"
                placeholder="Price"
                value={item.unitPrice}
                onChange={(e) =>
                  setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, unitPrice: Number(e.target.value) } : r)))
                }
                className="h-8 text-xs"
              />
              <Input
                type="number"
                step="0.1"
                placeholder="Disc %"
                value={item.discountPercent}
                onChange={(e) =>
                  setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, discountPercent: Number(e.target.value) } : r)))
                }
                className="h-8 text-xs"
              />
              <div className="flex gap-1">
                <Input
                  type="number"
                  step="0.1"
                  placeholder="Tax %"
                  value={item.taxRatePercent}
                  onChange={(e) =>
                    setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, taxRatePercent: Number(e.target.value) } : r)))
                  }
                  className="h-8 text-xs"
                />
                {items.length > 1 ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 w-8 p-0"
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        {/* Decimal-safe summary */}
        <div className="grid gap-3 rounded-lg border bg-muted/30 p-3.5 text-xs sm:grid-cols-5">
          <div><p className="text-muted-foreground">One-time</p><p className="font-semibold">{formatCurrency(totals.oneTimeTotal, currency)}</p></div>
          <div><p className="text-muted-foreground">Monthly recurring</p><p className="font-semibold">{formatCurrency(totals.monthlyRecurringTotal, currency)}</p></div>
          <div><p className="text-muted-foreground">Annual recurring</p><p className="font-semibold">{formatCurrency(totals.annualRecurringTotal, currency)}</p></div>
          <div><p className="text-muted-foreground">Discount / Tax</p><p className="font-semibold">-{formatCurrency(totals.discountTotal, currency)} / +{formatCurrency(totals.taxTotal, currency)}</p></div>
          <div><p className="text-muted-foreground">Grand total</p><p className="text-sm font-semibold">{formatCurrency(totals.grandTotal, currency)}</p></div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} placeholder="Payment terms" className="text-xs" />
          <Input value={terms} onChange={(e) => setTerms(e.target.value)} placeholder="Terms & conditions" className="text-xs" />
        </div>

        <Button size="sm" disabled={busy || !dealId} onClick={handleSaveProposal}>
          {busy ? "Saving..." : "Save Proposal Draft (v1)"}
        </Button>
      </div>

      {/* Existing proposals & approvals */}
      <div className="space-y-2 rounded-xl border bg-card/80 p-5">
        <h2 className="text-base font-semibold">Saved Proposals</h2>
        {proposals.length === 0 ? (
          <p className="text-xs text-muted-foreground">No proposals created yet.</p>
        ) : (
          proposals.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs">
              <div>
                <p className="font-medium">{p.title} (v{p.current_version_number})</p>
                <p className="text-muted-foreground">
                  One-time {formatCurrency(p.one_time_total, p.currency)} · Monthly {formatCurrency(p.monthly_recurring_total, p.currency)} · Annual {formatCurrency(p.annual_recurring_total, p.currency)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="capitalize">{p.status.replaceAll("_", " ")}</Badge>
                {canApprove && p.status === "draft" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={async () => {
                      const res = await approveProposalAction(p.id, "approved");
                      setFeedback(res.error ?? res.success ?? null);
                    }}
                  >
                    <CheckCircle2 className="mr-1 h-3 w-3" /> Approve
                  </Button>
                ) : null}
                {["approved", "shared", "viewed"].includes(p.status) ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={async () => {
                      const res = await createProposalShareLinkAction(p.id);
                      setFeedback(res.error ?? res.success ?? null);
                      if (res.shareUrl) setShareUrl(res.shareUrl);
                    }}
                  >
                    Create Share Link
                  </Button>
                ) : null}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Discount approvals & policy */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2 rounded-xl border bg-card/80 p-5 text-xs">
          <h3 className="text-sm font-semibold">Pending Discount Approvals</h3>
          {discountApprovals.length === 0 ? (
            <p className="text-muted-foreground">No discount approval requests.</p>
          ) : (
            discountApprovals.map((req) => (
              <div key={req.id} className="flex items-center justify-between gap-2 rounded border px-3 py-2">
                <div>
                  <p className="font-medium">{req.requested_discount_percent}% ({req.required_role} required)</p>
                  <p className="text-muted-foreground">{req.reason}</p>
                </div>
                {req.status === "pending" && canApprove ? (
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      className="h-7 text-xs"
                      onClick={async () => {
                        const res = await decideDiscountApprovalAction(req.id, "approved");
                        setFeedback(res.error ?? res.success ?? null);
                      }}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={async () => {
                        const res = await decideDiscountApprovalAction(req.id, "rejected");
                        setFeedback(res.error ?? res.success ?? null);
                      }}
                    >
                      Reject
                    </Button>
                  </div>
                ) : (
                  <Badge variant="outline" className="capitalize">{req.status}</Badge>
                )}
              </div>
            ))
          )}
        </div>

        {canEditPolicy ? (
          <form action={policyAction} className="space-y-3 rounded-xl border bg-card/80 p-5 text-xs">
            <h3 className="text-sm font-semibold">Discount Approval Thresholds</h3>
            {policyState.error ? <p className="text-destructive">{policyState.error}</p> : null}
            {policyState.success ? <p className="text-primary">{policyState.success}</p> : null}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Sales max discount %</Label>
                <Input name="salesMaxDiscountPercent" type="number" defaultValue={5} className="h-8 text-xs" />
              </div>
              <div>
                <Label className="text-xs">Manager max discount %</Label>
                <Input name="managerMaxDiscountPercent" type="number" defaultValue={15} className="h-8 text-xs" />
              </div>
            </div>
            <Button type="submit" size="sm" disabled={policyPending}>Save Policy</Button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
