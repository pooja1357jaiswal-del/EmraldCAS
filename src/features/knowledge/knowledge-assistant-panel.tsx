"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { KnowledgeAIConfigStatus } from "@/lib/knowledge/ai-provider";
import { ASSISTANT_QUICK_QUESTIONS } from "@/lib/knowledge/constants";
import type { StructuredAssistantOutput } from "@/lib/knowledge/schemas";
import type { ConversationSummary, ProspectOption } from "./types";

type Citation = {
  id: string;
  kind: string;
  title: string;
  source: string | null;
  author: string | null;
  similarity: number | null;
  excerpt: string;
};

type AssistantResponse = {
  conversationId: string;
  retrievalMode: "vector" | "keyword_fallback" | "none";
  vectorWarning: string | null;
  answer: StructuredAssistantOutput;
  citations: Citation[];
  provider: string;
  model: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
    embeddingTokens: number;
    estimatedCostUsd: number;
  };
};

export function KnowledgeAssistantPanel({
  activeBusinessUnitName,
  aiStatus,
  prospects,
  conversations,
  initialProspectId,
}: {
  activeBusinessUnitName: string;
  aiStatus: KnowledgeAIConfigStatus;
  prospects: ProspectOption[];
  conversations: ConversationSummary[];
  initialProspectId?: string;
}) {
  const [prospectId, setProspectId] = useState(initialProspectId ?? "");
  const [conversationId, setConversationId] = useState("");
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AssistantResponse | null>(null);
  const [historyMessages, setHistoryMessages] = useState<
    Array<{ id: string; role: string; content: string; created_at: string }>
  >([]);
  const [copied, setCopied] = useState(false);

  async function submitQuestion(promptText?: string) {
    const q = (promptText ?? question).trim();
    if (q.length < 3) return;
    if (promptText) setQuestion(promptText);

    setLoading(true);
    setError("");
    setCopied(false);

    try {
      const response = await fetch("/api/knowledge/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          prospectId: prospectId || undefined,
          conversationId: conversationId || undefined,
        }),
      });
      const body = await response.json().catch(() => ({
        error: "Invalid assistant response.",
      }));

      if (!response.ok) {
        setError(body.error ?? "Assistant could not generate a response.");
        if (Array.isArray(body.retrievedKnowledge)) {
          setResult({
            conversationId: "",
            retrievalMode: body.retrievalMode ?? "none",
            vectorWarning: null,
            answer: {
              summaryAnswer:
                "AI completion is not configured, but matching approved knowledge was retrieved below.",
              factsFromCrm: [],
              evidenceFromResearch: [],
              approvedInternalKnowledge: body.retrievedKnowledge.map(
                (item: { title: string; source?: string | null }) =>
                  `${item.title}${item.source ? ` (${item.source})` : ""}`,
              ),
              aiGeneratedSuggestions: [],
              recommendedScriptOrMessage: null,
              followUpQuestions: [],
              insufficientKnowledge: true,
              knowledgeGaps: ["AI provider credentials are not configured."],
              citedSourceIds: [],
            },
            citations: body.retrievedKnowledge,
            provider: "unconfigured",
            model: "none",
            usage: {
              inputTokens: 0,
              outputTokens: 0,
              embeddingTokens: 0,
              estimatedCostUsd: 0,
            },
          });
        }
      } else {
        setResult(body as AssistantResponse);
        if (body.conversationId) setConversationId(body.conversationId);
      }
    } catch {
      setError("Network error while contacting AI Sales Assistant.");
    } finally {
      setLoading(false);
    }
  }

  async function loadConversation(id: string) {
    setConversationId(id);
    setError("");
    const res = await fetch(
      `/api/knowledge/assistant?conversationId=${encodeURIComponent(id)}`,
    );
    if (!res.ok) return;
    const data = await res.json().catch(() => null);
    if (Array.isArray(data?.messages)) {
      setHistoryMessages(data.messages);
      const lastAssistant = [...data.messages]
        .reverse()
        .find((m: { role: string }) => m.role === "assistant");
      if (lastAssistant) {
        try {
          const parsed = JSON.parse(lastAssistant.content);
          setResult({
            conversationId: id,
            retrievalMode: lastAssistant.retrieval_mode ?? "keyword_fallback",
            vectorWarning: null,
            answer: parsed,
            citations: lastAssistant.citations ?? [],
            provider: lastAssistant.provider ?? "openai-compatible",
            model: lastAssistant.model ?? "",
            usage: {
              inputTokens: lastAssistant.input_tokens ?? 0,
              outputTokens: lastAssistant.output_tokens ?? 0,
              embeddingTokens: lastAssistant.embedding_tokens ?? 0,
              estimatedCostUsd: Number(lastAssistant.estimated_cost_usd ?? 0),
            },
          });
        } catch {
          // ignore malformed historical message
        }
      }
    }
  }

  async function copyScript(text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-4">
      {!aiStatus.chatConfigured ? (
        <div role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-4 text-sm">
          <p className="font-medium">AI Chat Provider Not Configured</p>
          <p className="mt-1 text-muted-foreground">
            Set <code>AI_PROVIDER_API_KEY</code>, <code>AI_PROVIDER_BASE_URL</code>, and{" "}
            <code>AI_PROVIDER_MODEL</code> in server environment variables to enable AI synthesis.
            Knowledge retrieval still runs against approved records.
          </p>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[260px_1fr_320px]">
        <aside className="space-y-4 rounded-lg border bg-card p-4">
          <div>
            <Label htmlFor="assistant-prospect">Prospect context (optional)</Label>
            <select
              id="assistant-prospect"
              value={prospectId}
              onChange={(e) => setProspectId(e.target.value)}
              className="mt-2 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
            >
              <option value="">General ({activeBusinessUnitName})</option>
              {prospects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.business_name} ({p.qualification_status})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Quick prompts
            </p>
            <div className="flex flex-col gap-1.5">
              {ASSISTANT_QUICK_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => submitQuestion(q)}
                  disabled={loading}
                  className="rounded-md border px-2.5 py-1.5 text-left text-xs hover:bg-muted disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 border-t pt-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Recent threads
              </p>
              <button
                type="button"
                className="text-xs underline"
                onClick={() => {
                  setConversationId("");
                  setHistoryMessages([]);
                  setResult(null);
                }}
              >
                New
              </button>
            </div>
            {conversations.length === 0 ? (
              <p className="text-xs text-muted-foreground">No saved conversations yet.</p>
            ) : (
              <div className="space-y-1">
                {conversations.slice(0, 8).map((conv) => (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => loadConversation(conv.id)}
                    className={`w-full truncate rounded px-2 py-1 text-left text-xs ${
                      conversationId === conv.id
                        ? "bg-muted font-medium"
                        : "text-muted-foreground hover:bg-muted/60"
                    }`}
                  >
                    {conv.title || "Untitled conversation"}
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        <section className="space-y-4 rounded-lg border bg-card p-5">
          <div>
            <Label htmlFor="assistant-question">Ask EMRALD Sales Intelligence</Label>
            <Textarea
              id="assistant-question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="mt-2 min-h-28"
              placeholder="Ask how to approach a prospect, write a WhatsApp opener, handle an objection, explain ROI, or prep a meeting..."
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                Scoped to <strong>{activeBusinessUnitName}</strong>
                {aiStatus.embeddingConfigured
                  ? " • pgvector embeddings enabled"
                  : " • keyword fallback mode"}
              </span>
              <Button
                type="button"
                onClick={() => submitQuestion()}
                disabled={loading || question.trim().length < 3}
              >
                {loading ? "Generating grounded answer..." : "Ask assistant"}
              </Button>
            </div>
          </div>

          {error ? (
            <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              {error}
            </p>
          ) : null}

          {historyMessages.length > 0 ? (
            <div className="space-y-2 border-t pt-3">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Conversation history ({historyMessages.length} messages)
              </p>
              <div className="max-h-40 space-y-1.5 overflow-y-auto text-xs">
                {historyMessages
                  .filter((m) => m.role === "user")
                  .map((m) => (
                    <div key={m.id} className="rounded bg-muted px-2.5 py-1.5">
                      <span className="font-medium">You:</span> {m.content}
                    </div>
                  ))}
              </div>
            </div>
          ) : null}

          {result ? (
            <div className="space-y-4 border-t pt-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant={result.retrievalMode === "vector" ? "secondary" : "outline"}>
                  Retrieval: {result.retrievalMode}
                </Badge>
                {result.model && result.model !== "none" ? (
                  <Badge variant="outline">
                    {result.provider} / {result.model}
                  </Badge>
                ) : null}
                {result.usage.inputTokens > 0 ? (
                  <Badge variant="outline">
                    {result.usage.inputTokens + result.usage.outputTokens} tokens • ~$
                    {result.usage.estimatedCostUsd.toFixed(5)}
                  </Badge>
                ) : null}
                {result.answer.insufficientKnowledge ? (
                  <Badge variant="destructive">Insufficient approved knowledge</Badge>
                ) : null}
              </div>

              {result.vectorWarning ? (
                <p className="text-xs text-muted-foreground">{result.vectorWarning}</p>
              ) : null}

              <div className="rounded-md border bg-muted/40 p-4 text-sm">
                <p className="font-medium">Executive Answer</p>
                <p className="mt-1.5 whitespace-pre-wrap">{result.answer.summaryAnswer}</p>
              </div>

              {result.answer.recommendedScriptOrMessage ? (
                <div className="rounded-md border p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium">Recommended Script / Message</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => copyScript(result.answer.recommendedScriptOrMessage ?? "")}
                    >
                      {copied ? "Copied" : "Copy"}
                    </Button>
                  </div>
                  <pre className="mt-2 whitespace-pre-wrap font-sans text-sm">
                    {result.answer.recommendedScriptOrMessage}
                  </pre>
                </div>
              ) : null}

              <div className="grid gap-3 md:grid-cols-2">
                <EvidenceList title="Facts from CRM" items={result.answer.factsFromCrm} />
                <EvidenceList
                  title="Evidence from Research"
                  items={result.answer.evidenceFromResearch}
                />
                <EvidenceList
                  title="Approved Internal Knowledge"
                  items={result.answer.approvedInternalKnowledge}
                />
                <EvidenceList
                  title="AI-Generated Suggestions"
                  items={result.answer.aiGeneratedSuggestions}
                />
              </div>

              {result.answer.followUpQuestions.length > 0 ? (
                <EvidenceList
                  title="Suggested Follow-up Questions"
                  items={result.answer.followUpQuestions}
                />
              ) : null}

              {result.answer.knowledgeGaps.length > 0 ? (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-xs">
                  <p className="font-medium">Knowledge Gaps Identified</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4">
                    {result.answer.knowledgeGaps.map((gap) => (
                      <li key={gap}>{gap}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>

        <aside className="space-y-3 rounded-lg border bg-card p-4">
          <h3 className="text-sm font-semibold">Verified Citations</h3>
          {!result || result.citations.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Citations from approved documents, playbooks, objections, and templates appear here.
            </p>
          ) : (
            <ul className="space-y-3 text-xs">
              {result.citations.map((c, idx) => (
                <li key={`${c.id}-${idx}`} className="rounded-md border p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline">{c.kind}</Badge>
                    {c.similarity != null ? (
                      <span className="text-muted-foreground">
                        {(c.similarity * 100).toFixed(0)}% match
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 font-medium">{c.title}</p>
                  {c.source ? (
                    <p className="text-muted-foreground">Source: {c.source}</p>
                  ) : null}
                  {c.author ? (
                    <p className="text-muted-foreground">Author: {c.author}</p>
                  ) : null}
                  {c.excerpt ? (
                    <p className="mt-1.5 line-clamp-3 text-muted-foreground">{c.excerpt}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}

function EvidenceList({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="rounded-md border p-3 text-xs">
      <p className="font-semibold">{title}</p>
      {items.length === 0 ? (
        <p className="mt-1 text-muted-foreground">None cited for this query.</p>
      ) : (
        <ul className="mt-1.5 list-disc space-y-1 pl-4">
          {items.map((item, index) => (
            <li key={`${title}-${index}`}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
