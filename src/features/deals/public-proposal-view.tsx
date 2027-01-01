"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency } from "@/lib/deals/money";

export function PublicProposalView({ token }: { token: string }) {
  const [data, setData] = useState<{
    proposal: {
      title: string;
      currency: string;
      status: string;
      paymentTerms: string | null;
      termsAndConditions: string | null;
    };
    version: {
      versionNumber: number;
      content: { executiveSummary?: string; scopeOfWork?: string };
      items: Array<{ title: string; billingCycle: string; quantity: number; unitPrice: number }>;
      totals: {
        oneTimeTotal: string;
        monthlyRecurringTotal: string;
        annualRecurringTotal: string;
        grandTotal: string;
      };
    };
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch(`/api/proposals/public?token=${encodeURIComponent(token)}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Proposal unavailable.");
        if (active) setData(json);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Failed to load proposal.");
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [token]);

  async function submitDecision(action: "accept" | "reject") {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/proposals/public", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action, name, email, rejectionReason }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to record response.");
      setMessage(json.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  if (message) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border bg-card p-8 text-center">
        <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-primary" />
        <h1 className="text-xl font-semibold">Response Recorded</h1>
        <p className="mt-2 text-sm text-muted-foreground">{message}</p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border bg-card p-8 text-center text-sm text-destructive">
        {error}
      </div>
    );
  }

  if (!data) {
    return <p className="text-center text-sm text-muted-foreground">Loading proposal...</p>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 rounded-2xl border bg-card p-6 shadow-sm md:p-8">
      <div className="flex items-start justify-between gap-4 border-b pb-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            EMRALD CAS Proposal · Version {data.version.versionNumber}
          </p>
          <h1 className="mt-1 text-2xl font-semibold">{data.proposal.title}</h1>
        </div>
        <FileText className="h-7 w-7 text-primary" />
      </div>

      {data.version.content.executiveSummary ? (
        <section className="space-y-1">
          <h2 className="text-sm font-semibold">Executive Summary</h2>
          <p className="text-sm text-muted-foreground">{data.version.content.executiveSummary}</p>
        </section>
      ) : null}

      {data.version.content.scopeOfWork ? (
        <section className="space-y-1">
          <h2 className="text-sm font-semibold">Scope of Work</h2>
          <p className="text-sm text-muted-foreground">{data.version.content.scopeOfWork}</p>
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Investment Summary ({data.proposal.currency})</h2>
        <div className="divide-y rounded-lg border text-sm">
          {data.version.items.map((item, idx) => (
            <div key={idx} className="flex items-center justify-between px-4 py-2.5">
              <span>{item.title} ({item.billingCycle.replaceAll("_", " ")}) × {item.quantity}</span>
              <span className="font-medium">{formatCurrency(item.unitPrice, data.proposal.currency)}</span>
            </div>
          ))}
        </div>
        <div className="grid gap-2 rounded-lg bg-muted/40 p-3 text-xs sm:grid-cols-3">
          <div>One-time: <strong>{formatCurrency(data.version.totals.oneTimeTotal, data.proposal.currency)}</strong></div>
          <div>Monthly: <strong>{formatCurrency(data.version.totals.monthlyRecurringTotal, data.proposal.currency)}</strong></div>
          <div>Annual: <strong>{formatCurrency(data.version.totals.annualRecurringTotal, data.proposal.currency)}</strong></div>
        </div>
      </section>

      {data.proposal.paymentTerms ? (
        <p className="text-xs text-muted-foreground"><strong>Payment terms:</strong> {data.proposal.paymentTerms}</p>
      ) : null}
      {data.proposal.termsAndConditions ? (
        <p className="text-xs text-muted-foreground"><strong>Terms:</strong> {data.proposal.termsAndConditions}</p>
      ) : null}

      <div className="space-y-3 border-t pt-4">
        <p className="text-xs text-muted-foreground">
          Note: Viewing this link does not accept the proposal. Submit below to record manual acceptance or rejection of Version {data.version.versionNumber}.
        </p>
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label className="text-xs">Full name *</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><Label className="text-xs">Email *</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        </div>
        <Textarea
          rows={2}
          placeholder="Optional note or rejection reason"
          value={rejectionReason}
          onChange={(e) => setRejectionReason(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || !name || !email} onClick={() => submitDecision("accept")}>
            Accept Proposal (v{data.version.versionNumber})
          </Button>
          <Button variant="outline" disabled={busy || !name || !email} onClick={() => submitDecision("reject")}>
            Decline
          </Button>
        </div>
      </div>
    </div>
  );
}
