"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AUTONOMY_LEVELS,
  COMMON_OBJECTIONS,
  type AiFeature,
} from "@/lib/ai/types";

type BusinessProfileOpt = {
  id: string;
  name: string;
  industry: string | null;
  currency: string;
};

type ProspectOpt = {
  id: string;
  business_unit_id: string;
  business_name: string;
  industry: string | null;
  qualification_status: string;
};

type UsageLogRow = {
  id: string;
  feature: string;
  provider: string;
  model: string;
  status: string;
  total_tokens: number;
  estimated_cost_usd: number;
  latency_ms: number;
  created_at: string;
};

type RecommendationRow = {
  id: string;
  title: string;
  reason: string;
  priority: string;
  status: string;
  expected_objective: string | null;
  uncertainty_note: string | null;
};

type StructuredOutput = {
  answer: string;
  verifiedFactsUsed: string[];
  hypothesesOrAssumptions: string[];
  missingInformation: string[];
  outreachDraft: {
    subject: string | null;
    openingHook: string;
    body: string;
    cta: string;
    personalizationReason: string;
  } | null;
  objectionAnalysis: {
    interpretation: string;
    underlyingConcern: string;
    recommendedResponse: string;
    followUpQuestion: string;
    nextStep: string;
    alternativeApproach: string;
  } | null;
};

const MODES: Array<{ id: AiFeature; label: string; placeholder: string }> = [
  { id: "chat", label: "Sales Assistant", placeholder: "Ask anything about your active business profile, prospect, or deal strategy..." },
  { id: "prospect_intelligence", label: "Prospect Intelligence", placeholder: "Analyze this prospect's industry needs, pain points, and qualification gaps..." },
  { id: "outreach_draft", label: "Outreach Generator", placeholder: "Describe the outreach goal (e.g., cold email, WhatsApp follow-up, LinkedIn intro)..." },
  { id: "objection_handling", label: "Objection Handling", placeholder: "Paste or describe the prospect's objection..." },
  { id: "next_best_action", label: "Next Best Action", placeholder: "Recommend the highest-leverage next steps for this prospect..." },
  { id: "sales_strategy", label: "AI Sales Strategist", placeholder: "Request a GTM, outreach, or offer positioning strategy for this business profile..." },
];

export function AiAssistantWorkspace({
  businessProfiles,
  initialProfileId,
  prospects,
  usageLogs,
  recommendations,
  aiConfigured,
  chatModel,
  autonomyLevel,
}: {
  businessProfiles: BusinessProfileOpt[];
  initialProfileId: string;
  prospects: ProspectOpt[];
  usageLogs: UsageLogRow[];
  recommendations: RecommendationRow[];
  aiConfigured: boolean;
  chatModel: string | null;
  autonomyLevel: number;
}) {
  const [feature, setFeature] = useState<AiFeature>("chat");
  const [businessProfileId, setBusinessProfileId] = useState(initialProfileId);
  const [prospectId, setProspectId] = useState("");
  const [channel, setChannel] = useState<"email" | "whatsapp" | "linkedin" | "instagram" | "voice">("email");
  const [tone, setTone] = useState("consultative");
  const [objectionText, setObjectionText] = useState("");
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [output, setOutput] = useState<StructuredOutput | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const scopedProspects = prospects.filter((p) => p.business_unit_id === businessProfileId);
  const currentMode = MODES.find((m) => m.id === feature) ?? MODES[0];
  const levelInfo = AUTONOMY_LEVELS.find((l) => l.level === autonomyLevel) ?? AUTONOMY_LEVELS[3];

  async function runAssistant(e: React.FormEvent) {
    e.preventDefault();
    if (!businessProfileId || !prompt.trim()) return;
    setLoading(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/ai/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          feature,
          businessProfileId,
          prospectId: prospectId || undefined,
          prompt,
          channel: feature === "outreach_draft" ? channel : undefined,
          objectionText: feature === "objection_handling" ? objectionText : undefined,
          tone,
        }),
      });
      const json = await res.json();
      setWarnings(json.injectionWarnings ?? []);
      if (!res.ok) throw new Error(json.error || "AI request failed.");
      setOutput(json.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI request failed.");
    } finally {
      setLoading(false);
    }
  }

  async function executeApprovedAction(
    actionName: "create_crm_note" | "create_follow_up_task" | "create_outreach_draft",
    payload: Record<string, unknown>,
  ) {
    if (!prospectId) {
      setFeedback("Select a prospect first to save to CRM or create an approval draft.");
      return;
    }
    const res = await fetch("/api/ai/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actionName,
        businessProfileId,
        prospectId,
        idempotencyKey: `ai:${actionName}:${prospectId}:${Date.now()}`,
        confirmed: true,
        payload,
      }),
    });
    const json = await res.json();
    setFeedback(json.error ?? json.message ?? "Action processed.");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            AI Sales Assistant & Intelligence
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Context-aware assistant grounded in your active Business Profile, CRM, Research, and Approved Knowledge.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="outline">
            <ShieldCheck className="mr-1 size-3.5 text-blue-400" />
            Level {levelInfo.level}: {levelInfo.name}
          </Badge>
          <Badge variant={aiConfigured ? "default" : "secondary"}>
            {aiConfigured ? `Model: ${chatModel}` : "AI Provider Not Configured"}
          </Badge>
        </div>
      </div>

      {!aiConfigured ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">AI Provider Credentials Required</p>
            <p className="mt-0.5 text-amber-200/80">
              Set <code>AI_PROVIDER_API_KEY</code>, <code>AI_PROVIDER_BASE_URL</code>, and <code>AI_PROVIDER_MODEL</code> in <code>.env.local</code>. Never fabricate responses when unconfigured.
            </p>
          </div>
        </div>
      ) : null}

      {/* Context Selectors */}
      <div className="grid gap-3 rounded-xl border bg-card/80 p-4 sm:grid-cols-4 text-xs">
        <div className="space-y-1">
          <Label className="text-xs">Active Business Profile *</Label>
          <select
            value={businessProfileId}
            onChange={(e) => {
              setBusinessProfileId(e.target.value);
              setProspectId("");
            }}
            className="h-9 w-full rounded-md border bg-background px-2"
          >
            {businessProfiles.map((bp) => (
              <option key={bp.id} value={bp.id}>
                {bp.name} ({bp.currency})
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Prospect Context (Optional)</Label>
          <select
            value={prospectId}
            onChange={(e) => setProspectId(e.target.value)}
            className="h-9 w-full rounded-md border bg-background px-2"
          >
            <option value="">General (Business Profile only)</option>
            {scopedProspects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.business_name} ({p.qualification_status})
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Channel (for Outreach)</Label>
          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value as typeof channel)}
            className="h-9 w-full rounded-md border bg-background px-2"
          >
            <option value="email">Email</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="linkedin">LinkedIn</option>
            <option value="instagram">Instagram</option>
            <option value="voice">Sales Call / Voice</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Tone</Label>
          <Input value={tone} onChange={(e) => setTone(e.target.value)} className="h-9 text-xs" />
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-1 border-b">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setFeature(m.id)}
            className={`border-b-2 px-3 py-2 text-xs font-medium transition ${
              feature === m.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        {/* Left: Prompt & Structured Output */}
        <div className="space-y-4">
          <form onSubmit={runAssistant} className="space-y-3 rounded-xl border bg-card/80 p-5">
            {feature === "objection_handling" ? (
              <div className="space-y-2">
                <Label className="text-xs">Common Objection Presets</Label>
                <div className="flex flex-wrap gap-1.5">
                  {COMMON_OBJECTIONS.map((obj) => (
                    <button
                      key={obj}
                      type="button"
                      onClick={() => {
                        setObjectionText(obj);
                        setPrompt(`How should I handle the objection: "${obj}"?`);
                      }}
                      className="rounded-md border px-2 py-1 text-[11px] hover:border-primary"
                    >
                      {obj}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <Textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={currentMode.placeholder}
            />

            {warnings.length > 0 ? (
              <p className="text-xs text-amber-400">
                Prompt-injection defense flagged: {warnings.join(", ")}. Untrusted instructions ignored.
              </p>
            ) : null}
            {error ? <p className="text-xs text-destructive">{error}</p> : null}
            {feedback ? <p className="text-xs text-primary">{feedback}</p> : null}

            <Button type="submit" size="sm" disabled={loading || !businessProfileId || !prompt.trim()}>
              <Send className="mr-1.5 size-3.5" />
              {loading ? "Thinking..." : `Run ${currentMode.label}`}
            </Button>
          </form>

          {output ? (
            <div className="space-y-4 rounded-xl border bg-card/80 p-5 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                  <Bot className="size-4 text-blue-400" /> Structured AI Output
                </h2>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() =>
                      executeApprovedAction("create_crm_note", {
                        title: `AI ${currentMode.label}`,
                        body: output.answer,
                      })
                    }
                  >
                    Save Note to CRM
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() =>
                      executeApprovedAction("create_follow_up_task", {
                        title: `Follow-up from AI ${currentMode.label}`,
                        body: output.answer.slice(0, 500),
                      })
                    }
                  >
                    Create Follow-up Task
                  </Button>
                </div>
              </div>

              <p className="whitespace-pre-wrap text-sm leading-relaxed">{output.answer}</p>

              {output.outreachDraft ? (
                <div className="space-y-2 rounded-lg border bg-background/50 p-3.5">
                  <div className="flex items-center justify-between">
                    <p className="font-semibold">Generated Outreach Draft (Approval Required)</p>
                    <Button
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() =>
                        executeApprovedAction("create_outreach_draft", {
                          channel,
                          subject: output.outreachDraft?.subject ?? undefined,
                          body: `${output.outreachDraft?.openingHook}\n\n${output.outreachDraft?.body}\n\n${output.outreachDraft?.cta}`.trim(),
                        })
                      }
                    >
                      Send to Step 14 Approval Queue
                    </Button>
                  </div>
                  {output.outreachDraft.subject ? (
                    <p><strong>Subject:</strong> {output.outreachDraft.subject}</p>
                  ) : null}
                  <p className="whitespace-pre-wrap">{output.outreachDraft.body}</p>
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded border p-3">
                  <p className="font-semibold text-blue-400">Verified Facts Used</p>
                  <ul className="mt-1 list-disc pl-4 text-muted-foreground">
                    {output.verifiedFactsUsed.length === 0 ? <li>None cited</li> : output.verifiedFactsUsed.map((f, i) => <li key={i}>{f}</li>)}
                  </ul>
                </div>
                <div className="rounded border p-3">
                  <p className="font-semibold text-amber-400">Hypotheses & Missing Info</p>
                  <ul className="mt-1 list-disc pl-4 text-muted-foreground">
                    {[...output.hypothesesOrAssumptions, ...output.missingInformation].map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Right: Next Best Actions & Usage Analytics */}
        <div className="space-y-4">
          <div className="space-y-2 rounded-xl border bg-card/80 p-4 text-xs">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold">
              <Sparkles className="size-4 text-blue-400" /> Recommended Actions
            </h3>
            {recommendations.length === 0 ? (
              <p className="text-muted-foreground">No AI recommendations queued yet.</p>
            ) : (
              recommendations.slice(0, 6).map((r) => (
                <div key={r.id} className="space-y-1.5 rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{r.title}</span>
                    <Badge variant="outline" className="capitalize">{r.status}</Badge>
                  </div>
                  <p className="text-muted-foreground">{r.reason}</p>
                  {r.status === "pending" ? (
                    <div className="flex gap-2 pt-1">
                      <Button
                        size="sm"
                        className="h-6 text-[11px]"
                        onClick={async () => {
                          await fetch("/api/ai/actions", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ recommendationId: r.id, decision: "accepted" }),
                          });
                          setFeedback("Recommendation accepted.");
                        }}
                      >
                        <CheckCircle2 className="mr-1 size-3" /> Accept
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 text-[11px]"
                        onClick={async () => {
                          await fetch("/api/ai/actions", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ recommendationId: r.id, decision: "dismissed" }),
                          });
                          setFeedback("Recommendation dismissed.");
                        }}
                      >
                        Dismiss
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>

          <div className="space-y-2 rounded-xl border bg-card/80 p-4 text-xs">
            <h3 className="text-sm font-semibold">AI Usage & Cost Logs</h3>
            {usageLogs.length === 0 ? (
              <p className="text-muted-foreground">No AI requests logged yet.</p>
            ) : (
              usageLogs.slice(0, 8).map((u) => (
                <div key={u.id} className="flex items-center justify-between rounded border px-2.5 py-1.5">
                  <div>
                    <p className="font-medium">{u.feature} · {u.model}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {u.total_tokens} tok · ${Number(u.estimated_cost_usd).toFixed(5)} · {u.latency_ms}ms
                    </p>
                  </div>
                  <Badge variant="outline" className="capitalize">{u.status}</Badge>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
