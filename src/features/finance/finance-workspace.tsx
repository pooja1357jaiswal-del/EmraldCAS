"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { CreditCard, FileText, Plus, Printer, RefreshCw } from "lucide-react";
import {
  createInvoiceAction,
  createSubscriptionAction,
  issueInvoiceAction,
  recordManualPaymentAction,
  recordRefundAction,
  type FinanceActionState,
} from "@/app/(dashboard)/finance-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency } from "@/lib/deals/money";
import { SUPPORTED_CURRENCIES } from "@/lib/deals/types";
import type { PaymentGatewayStatus } from "@/lib/finance/gateways";
import { computeFinanceSummaryByCurrency, computeGstInvoiceTotals, type TaxMode } from "@/lib/finance/tax-invoice";
import { PAYMENT_METHODS } from "@/lib/finance/types";

type ClientOpt = { id: string; company_name: string; billing_gstin?: string | null };
type InvoiceRow = {
  id: string;
  invoice_number: string;
  client_id: string;
  status: string;
  currency: string;
  invoice_date: string;
  due_date: string;
  subtotal: number;
  cgst_total: number;
  sgst_total: number;
  igst_total: number;
  tax_total: number;
  total_amount: number;
  amount_paid: number;
  outstanding_balance: number;
};
type PaymentRow = {
  id: string;
  invoice_id: string;
  client_id: string;
  amount: number;
  currency: string;
  payment_method: string;
  transaction_reference: string | null;
  status: string;
  paid_at: string | null;
};
type RefundRow = { id: string; currency: string; amount: number; status: string };
type SubscriptionRow = {
  id: string;
  name: string;
  client_id: string;
  billing_interval: string;
  amount: number;
  currency: string;
  next_billing_date: string;
  status: string;
  mandate_authorized: boolean;
};

export function FinanceWorkspace({
  businessUnitName,
  clients,
  invoices,
  payments,
  refunds,
  subscriptions,
  gateways,
  canApproveFinance,
  canRefund,
}: {
  businessUnitName: string;
  clients: ClientOpt[];
  invoices: InvoiceRow[];
  payments: PaymentRow[];
  refunds: RefundRow[];
  subscriptions: SubscriptionRow[];
  gateways: PaymentGatewayStatus[];
  canApproveFinance: boolean;
  canRefund: boolean;
}) {
  const [tab, setTab] = useState("overview");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Invoice composer state
  const [invClientId, setInvClientId] = useState(clients[0]?.id ?? "");
  const [currency, setCurrency] = useState<(typeof SUPPORTED_CURRENCIES)[number]>("INR");
  const [taxMode, setTaxMode] = useState<TaxMode>("exclusive");
  const [isInterState, setIsInterState] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [todayDate, setTodayDate] = useState("");

  useEffect(() => {
    const id = setTimeout(() => {
      const now = Date.now();
      setTodayDate(new Date(now).toISOString().slice(0, 10));
      setDueDate(new Date(now + 14 * 86_400_000).toISOString().slice(0, 10));
    }, 0);
    return () => clearTimeout(id);
  }, []);
  const [itemTitle, setItemTitle] = useState("");
  const [itemPrice, setItemPrice] = useState(0);
  const [itemTaxRate, setItemTaxRate] = useState(18);
  const [itemHsn, setItemHsn] = useState("");

  const [payState, payAction, payPending] = useActionState<FinanceActionState, FormData>(
    recordManualPaymentAction,
    {},
  );
  const [subState, subAction, subPending] = useActionState<FinanceActionState, FormData>(
    createSubscriptionAction,
    {},
  );
  const [refState, refAction, refPending] = useActionState<FinanceActionState, FormData>(
    recordRefundAction,
    {},
  );

  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c.company_name])), [clients]);
  const summary = useMemo(
    () => computeFinanceSummaryByCurrency({ invoices, refunds }),
    [invoices, refunds],
  );
  const previewTotals = useMemo(
    () =>
      computeGstInvoiceTotals({
        items: [{ quantity: 1, unitPrice: itemPrice, discountPercent: 0, taxRatePercent: itemTaxRate }],
        taxMode,
        isInterState,
      }),
    [itemPrice, itemTaxRate, taxMode, isInterState],
  );

  async function handleCreateInvoice() {
    setBusy(true);
    const res = await createInvoiceAction({
      clientId: invClientId,
      currency,
      invoiceDate: todayDate,
      dueDate,
      taxMode,
      isInterState,
      items: [
        {
          title: itemTitle || "Professional Services",
          hsnSac: itemHsn,
          quantity: 1,
          unitPrice: itemPrice,
          discountPercent: 0,
          taxRatePercent: itemTaxRate,
        },
      ],
    });
    setFeedback(res.error ?? res.success ?? null);
    setBusy(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Finance, Invoicing & Payments</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {businessUnitName} · GST-aware invoicing, immutable payment ledger, and recurring subscriptions.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => window.print()}>
          <Printer className="mr-1.5 h-4 w-4" /> Print / Export PDF
        </Button>
      </div>

      {/* Currency-isolated financial summary */}
      <div className="grid gap-3 md:grid-cols-2">
        {summary.length === 0 ? (
          <div className="rounded-xl border bg-card/70 p-4 text-xs text-muted-foreground">
            No issued invoices yet. Totals distinguish invoiced revenue, cash received, and outstanding receivables strictly by currency.
          </div>
        ) : (
          summary.map((s) => (
            <div key={s.currency} className="rounded-xl border bg-card/70 p-4 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {s.currency} Financial Summary
              </p>
              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div><p className="text-muted-foreground">Invoiced</p><p className="font-semibold">{formatCurrency(s.totalInvoiced, s.currency)}</p></div>
                <div><p className="text-muted-foreground">Cash received</p><p className="font-semibold">{formatCurrency(s.totalCollected, s.currency)}</p></div>
                <div><p className="text-muted-foreground">Outstanding</p><p className="font-semibold">{formatCurrency(s.outstandingReceivables, s.currency)}</p></div>
                <div><p className="text-muted-foreground">Refunded</p><p className="font-semibold">{formatCurrency(s.refundedTotal, s.currency)}</p></div>
              </div>
            </div>
          ))
        )}
      </div>

      {feedback ? (
        <div className="flex items-center justify-between rounded-lg border bg-card px-4 py-2 text-xs">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-muted-foreground">Dismiss</button>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-1 border-b print:hidden">
        {[
          { id: "overview", label: "Invoices" },
          { id: "payments", label: "Payments & Refunds" },
          { id: "subscriptions", label: "Recurring Billing" },
          { id: "gateways", label: "Gateways & Reminders" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`border-b-2 px-3.5 py-2 text-sm font-medium ${
              tab === t.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr]">
          <div className="space-y-3 rounded-xl border bg-card/80 p-5 text-xs print:hidden">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
              <Plus className="h-4 w-4 text-primary" /> Create GST-Aware Invoice
            </h2>
            <div className="space-y-1">
              <Label className="text-xs">Client *</Label>
              <select
                value={invClientId}
                onChange={(e) => setInvClientId(e.target.value)}
                className="flex h-8 w-full rounded-md border bg-background px-2"
              >
                <option value="">Select client</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Currency</Label>
                <select value={currency} onChange={(e) => setCurrency(e.target.value as (typeof SUPPORTED_CURRENCIES)[number])} className="h-8 w-full rounded-md border bg-background px-2">
                  {SUPPORTED_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <Label className="text-xs">Due date</Label>
                <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="h-8 text-xs" />
              </div>
              <div>
                <Label className="text-xs">Tax mode</Label>
                <select value={taxMode} onChange={(e) => setTaxMode(e.target.value as TaxMode)} className="h-8 w-full rounded-md border bg-background px-2">
                  <option value="exclusive">Tax Exclusive</option>
                  <option value="inclusive">Tax Inclusive</option>
                  <option value="exempt">Exempt / Zero-rated</option>
                </select>
              </div>
              <div className="flex items-end pb-1">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={isInterState} onChange={(e) => setIsInterState(e.target.checked)} />
                  Inter-state (IGST)
                </label>
              </div>
            </div>
            <Input placeholder="Line item description" value={itemTitle} onChange={(e) => setItemTitle(e.target.value)} className="h-8 text-xs" />
            <div className="grid grid-cols-3 gap-2">
              <Input type="number" step="0.01" placeholder="Price" value={itemPrice} onChange={(e) => setItemPrice(Number(e.target.value))} className="h-8 text-xs" />
              <Input type="number" step="0.1" placeholder="Tax %" value={itemTaxRate} onChange={(e) => setItemTaxRate(Number(e.target.value))} className="h-8 text-xs" />
              <Input placeholder="HSN/SAC" value={itemHsn} onChange={(e) => setItemHsn(e.target.value)} className="h-8 text-xs" />
            </div>
            <div className="rounded border bg-muted/30 p-2.5 text-[11px]">
              <p>Subtotal: <strong>{formatCurrency(previewTotals.subtotal, currency)}</strong></p>
              {isInterState ? (
                <p>IGST: {formatCurrency(previewTotals.igstTotal, currency)}</p>
              ) : (
                <p>CGST: {formatCurrency(previewTotals.cgstTotal, currency)} · SGST: {formatCurrency(previewTotals.sgstTotal, currency)}</p>
              )}
              <p className="mt-1 text-xs">Total: <strong>{formatCurrency(previewTotals.totalAmount, currency)}</strong></p>
            </div>
            <Button size="sm" disabled={busy || !invClientId} onClick={handleCreateInvoice}>
              {busy ? "Creating..." : "Create Draft Invoice"}
            </Button>
          </div>

          <div className="space-y-2 rounded-xl border bg-card/80 p-5 text-xs">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
              <FileText className="h-4 w-4 text-primary" /> Invoices ({invoices.length})
            </h2>
            {invoices.length === 0 ? (
              <p className="text-muted-foreground">No invoices created yet.</p>
            ) : (
              invoices.map((inv) => (
                <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5">
                  <div>
                    <p className="font-semibold">{inv.invoice_number} — {clientMap.get(inv.client_id) ?? "Client"}</p>
                    <p className="text-muted-foreground">
                      Total: {formatCurrency(inv.total_amount, inv.currency)} · Paid: {formatCurrency(inv.amount_paid, inv.currency)} · Balance: {formatCurrency(inv.outstanding_balance, inv.currency)} · Due {inv.due_date}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="capitalize">{inv.status.replaceAll("_", " ")}</Badge>
                    {canApproveFinance && inv.status === "draft" ? (
                      <Button
                        size="sm"
                        className="h-7 text-xs"
                        onClick={async () => {
                          const res = await issueInvoiceAction(inv.id);
                          setFeedback(res.error ?? res.success ?? null);
                        }}
                      >
                        Issue Invoice
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}

      {tab === "payments" ? (
        <div className="grid gap-5 lg:grid-cols-2 text-xs">
          <div className="space-y-4">
            <form action={payAction} className="space-y-3 rounded-xl border bg-card/80 p-5">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                <CreditCard className="h-4 w-4 text-primary" /> Record Verified Manual Payment
              </h2>
              {payState.error ? <p className="text-destructive">{payState.error}</p> : null}
              {payState.success ? <p className="text-primary">{payState.success}</p> : null}
              <select name="invoiceId" required className="h-8 w-full rounded-md border bg-background px-2">
                <option value="">Select issued invoice</option>
                {invoices
                  .filter((i) => ["issued", "partially_paid", "overdue"].includes(i.status))
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.invoice_number} (Balance {formatCurrency(i.outstanding_balance, i.currency)})
                    </option>
                  ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <Input name="amount" type="number" step="0.01" placeholder="Amount" required className="h-8" />
                <select name="paymentMethod" className="h-8 rounded-md border bg-background px-2">
                  {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
              <Input name="transactionReference" placeholder="UTR / Bank / Txn Reference" className="h-8" />
              <Button type="submit" size="sm" disabled={payPending || !canApproveFinance}>Record Payment</Button>
            </form>

            {canRefund ? (
              <form action={refAction} className="space-y-3 rounded-xl border bg-card/80 p-5">
                <h3 className="text-sm font-semibold">Issue Refund Record</h3>
                {refState.error ? <p className="text-destructive">{refState.error}</p> : null}
                {refState.success ? <p className="text-primary">{refState.success}</p> : null}
                <select name="paymentId" required className="h-8 w-full rounded-md border bg-background px-2">
                  <option value="">Select payment</option>
                  {payments.filter((p) => p.status === "successful").map((p) => (
                    <option key={p.id} value={p.id}>
                      {formatCurrency(p.amount, p.currency)} ({p.transaction_reference || p.id.slice(0, 8)})
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <Input name="amount" type="number" step="0.01" placeholder="Refund amount" required className="h-8" />
                  <Input name="reason" placeholder="Reason" required className="h-8" />
                </div>
                <Button type="submit" size="sm" variant="outline" disabled={refPending}>Record Refund</Button>
              </form>
            ) : null}
          </div>

          <div className="space-y-2 rounded-xl border bg-card/80 p-5">
            <h3 className="text-sm font-semibold">Payment Ledger ({payments.length})</h3>
            {payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded border px-3 py-2">
                <div>
                  <p className="font-medium">{formatCurrency(p.amount, p.currency)} · {p.payment_method}</p>
                  <p className="text-muted-foreground">{p.transaction_reference || "No ref"}</p>
                </div>
                <Badge variant="outline" className="capitalize">{p.status.replaceAll("_", " ")}</Badge>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {tab === "subscriptions" ? (
        <div className="grid gap-5 lg:grid-cols-2 text-xs">
          <form action={subAction} className="space-y-3 rounded-xl border bg-card/80 p-5">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
              <RefreshCw className="h-4 w-4 text-primary" /> Create Recurring Subscription
            </h2>
            {subState.error ? <p className="text-destructive">{subState.error}</p> : null}
            {subState.success ? <p className="text-primary">{subState.success}</p> : null}
            <select name="clientId" required className="h-8 w-full rounded-md border bg-background px-2">
              {clients.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
            </select>
            <Input name="name" placeholder="Monthly AI Automation Maintenance" required className="h-8" />
            <div className="grid grid-cols-3 gap-2">
              <select name="billingInterval" className="h-8 rounded-md border bg-background px-2">
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="half_yearly">Half-yearly</option>
                <option value="annual">Annual</option>
              </select>
              <Input name="amount" type="number" step="0.01" placeholder="Amount" required className="h-8" />
              <Input name="startDate" type="date" defaultValue={todayDate} required className="h-8" />
            </div>
            <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <input type="checkbox" name="mandateAuthorized" />
              Customer explicitly authorized recurring mandate
            </label>
            <Button type="submit" size="sm" disabled={subPending || !canApproveFinance}>Create Subscription</Button>
          </form>

          <div className="space-y-2 rounded-xl border bg-card/80 p-5">
            <h3 className="text-sm font-semibold">Active Subscriptions ({subscriptions.length})</h3>
            {subscriptions.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded border px-3 py-2">
                <div>
                  <p className="font-medium">{s.name}</p>
                  <p className="text-muted-foreground">
                    {formatCurrency(s.amount, s.currency)} / {s.billing_interval} · Next: {s.next_billing_date}
                  </p>
                </div>
                <Badge variant="outline" className="capitalize">{s.status}</Badge>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {tab === "gateways" ? (
        <div className="grid gap-4 md:grid-cols-2">
          {gateways.map((g) => (
            <div key={g.provider} className="rounded-xl border bg-card/80 p-5 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">{g.displayName}</h3>
                <Badge variant={g.configured ? "default" : "secondary"}>
                  {g.connectionStatus.replaceAll("_", " ")}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">{g.notes}</p>
              {g.missingEnvVars.length > 0 ? (
                <p className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
                  Missing: {g.missingEnvVars.join(", ")}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
