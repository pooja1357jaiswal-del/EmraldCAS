"use client";

import { useActionState, useMemo, useState } from "react";
import {
  createKnowledgeDocumentAction,
  createKnowledgeSourceAction,
  deleteKnowledgeDocumentAction,
  deleteKnowledgeSourceAction,
  importPhase3ExternalReferencesAction,
  transitionKnowledgeDocumentStatusAction,
  updateKnowledgeDocumentAction,
  updateKnowledgeSettingsAction,
  type KnowledgeActionState,
} from "@/app/(dashboard)/knowledge-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { KNOWLEDGE_CATEGORIES } from "@/lib/knowledge/constants";
import { KnowledgeAssistantPanel } from "./knowledge-assistant-panel";
import {
  ObjectionsSection,
  PlaybooksSection,
  TemplatesSection,
} from "./knowledge-playbooks-objections";
import type { KnowledgeDocumentRow, KnowledgeWorkspaceProps } from "./types";

const SECTIONS = [
  { id: "dashboard", label: "Dashboard" },
  { id: "library", label: "Library" },
  { id: "uploads", label: "Document Uploads" },
  { id: "sources", label: "External Resources" },
  { id: "playbooks", label: "Playbooks (4Cs)" },
  { id: "objections", label: "Objections" },
  { id: "templates", label: "Templates" },
  { id: "assistant", label: "AI Sales Assistant" },
  { id: "jobs", label: "Processing Jobs" },
  { id: "settings", label: "Settings" },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

function normalizeSection(raw?: string): SectionId {
  const lower = (raw ?? "").toLowerCase();
  const match = SECTIONS.find((s) => s.id === lower);
  return match ? match.id : "dashboard";
}

export function KnowledgeWorkspace(props: KnowledgeWorkspaceProps) {
  const [section, setSection] = useState<SectionId>(() =>
    normalizeSection(props.initialSection),
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            Sales Knowledge Base & AI Sales Intelligence
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Grounded playbooks, approved sales documents, objection intelligence, and RAG assistant for{" "}
            <strong>{props.activeBusinessUnit.name}</strong>.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant={props.aiStatus.chatConfigured ? "secondary" : "outline"}>
            AI Chat: {props.aiStatus.chatConfigured ? props.aiStatus.chatModel : "Not configured"}
          </Badge>
          <Badge variant={props.aiStatus.embeddingConfigured ? "secondary" : "outline"}>
            Embeddings:{" "}
            {props.aiStatus.embeddingConfigured
              ? props.aiStatus.embeddingModel
              : "Not configured (keyword fallback)"}
          </Badge>
        </div>
      </div>

      {props.unavailable ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
          Knowledge base tables are unavailable until Supabase migrations{" "}
          <code>20261226001100</code> and <code>20261226001200</code> are applied.
          No database metrics are fabricated.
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

      {section === "dashboard" ? (
        <DashboardSection props={props} onNavigate={setSection} />
      ) : null}
      {section === "library" ? (
        <LibrarySection
          documents={props.documents}
          activeBusinessUnitName={props.activeBusinessUnit.name}
          canApprove={props.canApprove}
        />
      ) : null}
      {section === "uploads" ? (
        <UploadsSection
          activeBusinessUnitName={props.activeBusinessUnit.name}
          maxFileSizeMb={props.settings.max_file_size_mb}
          embeddingConfigured={props.aiStatus.embeddingConfigured}
        />
      ) : null}
      {section === "sources" ? (
        <SourcesSection sources={props.sources} canApprove={props.canApprove} />
      ) : null}
      {section === "playbooks" ? (
        <PlaybooksSection
          playbooks={props.playbooks}
          activeBusinessUnitName={props.activeBusinessUnit.name}
          canApprove={props.canApprove}
        />
      ) : null}
      {section === "objections" ? (
        <ObjectionsSection
          objections={props.objections}
          services={props.services}
          activeBusinessUnitName={props.activeBusinessUnit.name}
          canApprove={props.canApprove}
        />
      ) : null}
      {section === "templates" ? (
        <TemplatesSection templates={props.templates} canApprove={props.canApprove} />
      ) : null}
      {section === "assistant" ? (
        <KnowledgeAssistantPanel
          activeBusinessUnitName={props.activeBusinessUnit.name}
          aiStatus={props.aiStatus}
          prospects={props.prospects}
          conversations={props.conversations}
          initialProspectId={props.initialProspectId}
        />
      ) : null}
      {section === "jobs" ? (
        <JobsSection jobs={props.jobs} documents={props.documents} />
      ) : null}
      {section === "settings" ? (
        <SettingsSection
          settings={props.settings}
          aiStatus={props.aiStatus}
          canApprove={props.canApprove}
        />
      ) : null}
    </div>
  );
}

function DashboardSection({
  props,
  onNavigate,
}: {
  props: KnowledgeWorkspaceProps;
  onNavigate: (id: SectionId) => void;
}) {
  const m = props.metrics;
  const cards = [
    ["Documents", m.documents ?? "-", `${m.approvedDocuments ?? 0} approved`],
    ["Indexed Chunks", m.chunks ?? "-", props.aiStatus.embeddingConfigured ? "Vector + text" : "Keyword-ready"],
    ["Sources & Links", m.sources ?? "-", "Attribution tracked"],
    ["4Cs Playbooks", m.playbooks ?? "-", "Structured workflows"],
    ["Objections", m.objections ?? "-", "Response frameworks"],
    ["Templates", m.templates ?? "-", "WhatsApp / Email / Call"],
    ["Processing Jobs", m.jobs ?? "-", `${m.failedJobs ?? 0} failed`],
    ["AI Token Usage", m.totalTokensUsed.toLocaleString(), `~$${m.estimatedCostUsd.toFixed(4)} est.`],
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([label, value, sub]) => (
          <div key={String(label)} className="rounded-lg border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">{label}</p>
            <p className="mt-1.5 text-2xl font-semibold">{value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border bg-card p-5">
          <h2 className="text-sm font-semibold">
            Active Business Unit Focus: {props.activeBusinessUnit.name}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Retrieval prioritizes organization-wide approved knowledge plus documents, playbooks, and services scoped to this workspace.
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {props.businessUnitFocusTopics.map((topic) => (
              <Badge key={topic} variant="outline">
                {topic}
              </Badge>
            ))}
          </div>
        </section>

        <section className="space-y-3 rounded-lg border bg-card p-5">
          <h2 className="text-sm font-semibold">Quick Actions</h2>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => onNavigate("uploads")}>
              Upload PDF / DOCX / CSV
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => onNavigate("assistant")}>
              Open AI Sales Assistant
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => onNavigate("playbooks")}>
              Manage 4Cs Playbooks
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => onNavigate("objections")}>
              Review Objections
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => onNavigate("sources")}>
              External References
            </Button>
          </div>
        </section>
      </div>
    </div>
  );
}

function LibrarySection({
  documents,
  activeBusinessUnitName,
  canApprove,
}: {
  documents: KnowledgeDocumentRow[];
  activeBusinessUnitName: string;
  canApprove: boolean;
}) {
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [scopeFilter, setScopeFilter] = useState("all");
  const [previewDoc, setPreviewDoc] = useState<KnowledgeDocumentRow | null>(null);
  const [editingDoc, setEditingDoc] = useState<KnowledgeDocumentRow | null>(null);
  const [statusMsg, setStatusMsg] = useState("");

  const [createState, createAction, creating] =
    useActionState<KnowledgeActionState, FormData>(createKnowledgeDocumentAction, {});
  const [editState, editAction, editing] =
    useActionState<KnowledgeActionState, FormData>(updateKnowledgeDocumentAction, {});

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return documents.filter((doc) => {
      if (categoryFilter !== "all" && doc.category !== categoryFilter) return false;
      if (statusFilter !== "all" && doc.status !== statusFilter) return false;
      if (scopeFilter !== "all" && doc.visibility !== scopeFilter) return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        (doc.description ?? "").toLowerCase().includes(q) ||
        doc.content.toLowerCase().includes(q) ||
        (doc.tags ?? []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [documents, query, categoryFilter, statusFilter, scopeFilter]);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 md:grid-cols-4">
        <Input
          placeholder="Search title, content, or tag..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Filter category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-2.5 text-sm"
        >
          <option value="all">All 15 categories</option>
          {KNOWLEDGE_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Filter status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-2.5 text-sm"
        >
          <option value="all">All statuses</option>
          <option value="approved">Approved</option>
          <option value="reviewed">Reviewed</option>
          <option value="draft">Draft</option>
          <option value="archived">Archived</option>
        </select>
        <select
          aria-label="Filter scope"
          value={scopeFilter}
          onChange={(e) => setScopeFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-2.5 text-sm"
        >
          <option value="all">All scopes</option>
          <option value="organization">Organization-wide</option>
          <option value="business_unit">Business unit</option>
          <option value="private">Private</option>
        </select>
      </div>

      {statusMsg ? <p role="status" className="text-xs text-muted-foreground">{statusMsg}</p> : null}

      <div className="grid gap-5 lg:grid-cols-[1fr_420px]">
        <div className="space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
              No knowledge documents match the current filters.
            </div>
          ) : (
            filtered.map((doc) => (
              <article key={doc.id} className="space-y-2 rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline">{doc.category}</Badge>
                      <Badge variant={doc.status === "approved" ? "secondary" : "outline"}>
                        {doc.status}
                      </Badge>
                      <Badge variant="outline">{doc.visibility}</Badge>
                      {doc.is_ai_generated ? (
                        <Badge variant="outline">AI-generated summary</Badge>
                      ) : null}
                      {doc.chunk_count ? (
                        <span className="text-xs text-muted-foreground">
                          {doc.chunk_count} chunks
                        </span>
                      ) : null}
                    </div>
                    <h3 className="mt-1.5 font-medium">{doc.title}</h3>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setPreviewDoc(previewDoc?.id === doc.id ? null : doc)}
                    >
                      {previewDoc?.id === doc.id ? "Hide" : "Preview"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEditingDoc(doc)}
                    >
                      Edit
                    </Button>
                    <a
                      href={`/api/knowledge/documents/${doc.id}/download`}
                      className="inline-flex h-8 items-center rounded-md border px-2.5 text-xs hover:bg-muted"
                    >
                      Download
                    </a>
                    {canApprove && doc.status !== "approved" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          const res = await transitionKnowledgeDocumentStatusAction(doc.id, "approved");
                          setStatusMsg(res.success ?? res.error ?? "");
                        }}
                      >
                        Approve
                      </Button>
                    ) : null}
                    {canApprove && doc.status !== "archived" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          const res = await transitionKnowledgeDocumentStatusAction(doc.id, "archived");
                          setStatusMsg(res.success ?? res.error ?? "");
                        }}
                      >
                        Archive
                      </Button>
                    ) : null}
                    {canApprove ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        onClick={async () => {
                          const res = await deleteKnowledgeDocumentAction(doc.id);
                          setStatusMsg(res.success ?? res.error ?? "");
                        }}
                      >
                        Delete
                      </Button>
                    ) : null}
                  </div>
                </div>

                {doc.description ? (
                  <p className="text-xs text-muted-foreground">{doc.description}</p>
                ) : null}
                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                  {doc.source ? <span>Source: {doc.source}</span> : null}
                  {doc.author_attribution ? <span>Author: {doc.author_attribution}</span> : null}
                  {doc.file_name ? <span>File: {doc.file_name}</span> : null}
                </div>
                {doc.tags?.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {doc.tags.map((tag) => (
                      <Badge key={tag} variant="outline" className="text-[11px]">
                        #{tag}
                      </Badge>
                    ))}
                  </div>
                ) : null}

                {previewDoc?.id === doc.id ? (
                  <pre className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-3 font-sans text-xs">
                    {doc.content}
                  </pre>
                ) : null}
              </article>
            ))
          )}
        </div>

        <form
          key={editingDoc?.id ?? "new-doc"}
          action={editingDoc ? editAction : createAction}
          className="space-y-3 rounded-lg border bg-card p-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              {editingDoc ? "Edit knowledge document" : "Add internal knowledge"}
            </h2>
            {editingDoc ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditingDoc(null)}>
                Cancel
              </Button>
            ) : null}
          </div>
          {editingDoc ? <input type="hidden" name="id" value={editingDoc.id} /> : null}
          <div className="space-y-1.5">
            <Label htmlFor="doc-title">Title</Label>
            <Input id="doc-title" name="title" defaultValue={editingDoc?.title ?? ""} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="doc-category">Category</Label>
            <select
              id="doc-category"
              name="category"
              defaultValue={editingDoc?.category ?? KNOWLEDGE_CATEGORIES[0]}
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
            >
              {KNOWLEDGE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="doc-source">Source</Label>
              <Input id="doc-source" name="source" defaultValue={editingDoc?.source ?? ""} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="doc-author">Author / attribution</Label>
              <Input id="doc-author" name="authorAttribution" defaultValue={editingDoc?.author_attribution ?? ""} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="doc-desc">Description</Label>
            <Input id="doc-desc" name="description" defaultValue={editingDoc?.description ?? ""} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="doc-content">Knowledge content</Label>
            <Textarea
              id="doc-content"
              name="content"
              className="min-h-36"
              defaultValue={editingDoc?.content ?? ""}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="doc-tags">Tags (comma separated)</Label>
            <Input id="doc-tags" name="tags" defaultValue={editingDoc?.tags?.join(", ") ?? ""} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="doc-vis">Visibility</Label>
              <select
                id="doc-vis"
                name="visibility"
                defaultValue={editingDoc?.visibility ?? "business_unit"}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="business_unit">{activeBusinessUnitName}</option>
                <option value="organization">Organization-wide</option>
                <option value="private">Private (only me)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="doc-status">Status</Label>
              <select
                id="doc-status"
                name="status"
                defaultValue={editingDoc?.status ?? "draft"}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="draft">Draft</option>
                <option value="reviewed">Reviewed</option>
                <option value="approved">Approved</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              name="isAiGenerated"
              defaultChecked={Boolean(editingDoc?.is_ai_generated)}
            />
            Mark as internally AI-generated summary (distinct from source material)
          </label>
          <ActionState state={editingDoc ? editState : createState} />
          <Button type="submit" disabled={creating || editing} className="w-full">
            {creating || editing
              ? "Saving & indexing..."
              : editingDoc
                ? "Update document"
                : "Save & index knowledge"}
          </Button>
        </form>
      </div>
    </div>
  );
}

function UploadsSection({
  activeBusinessUnitName,
  maxFileSizeMb,
  embeddingConfigured,
}: {
  activeBusinessUnitName: string;
  maxFileSizeMb: number;
  embeddingConfigured: boolean;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    documentId: string;
    chunksCreated: number;
    embedded: boolean;
    storageSaved: boolean;
    storageWarning?: string;
    embeddingError?: string;
  } | null>(null);

  async function handleUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setUploading(true);
    setError("");
    setResult(null);

    const formData = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/knowledge/upload", {
        method: "POST",
        body: formData,
      });
      const body = await response.json().catch(() => ({ error: "Invalid server response." }));
      if (!response.ok) {
        setError(body.error ?? "Upload failed.");
      } else {
        setResult(body);
        event.currentTarget.reset();
      }
    } catch {
      setError("Network error during upload.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <form onSubmit={handleUpload} className="grid gap-4 rounded-lg border bg-card p-5 md:grid-cols-2">
      <div className="md:col-span-2">
        <h2 className="text-base font-semibold">Upload & Process Sales Documents</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Supported formats: PDF, DOCX, TXT, Markdown (.md), CSV. Max size: {maxFileSizeMb} MB.{" "}
          {embeddingConfigured
            ? "Chunks will be embedded automatically."
            : "Embedding provider is not configured — chunks will be saved for keyword search until embeddings are configured."}
        </p>
      </div>

      <div className="space-y-1.5 md:col-span-2">
        <Label htmlFor="upload-file">Document file</Label>
        <Input
          id="upload-file"
          name="file"
          type="file"
          accept=".pdf,.docx,.txt,.md,.csv"
          required
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="upload-title">Title (optional, defaults to filename)</Label>
        <Input id="upload-title" name="title" />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="upload-category">Category</Label>
        <select
          id="upload-category"
          name="category"
          defaultValue={KNOWLEDGE_CATEGORIES[14]}
          className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
        >
          {KNOWLEDGE_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="upload-source">Source</Label>
        <Input id="upload-source" name="source" placeholder="Internal playbook / client deck / transcript" />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="upload-author">Author / attribution</Label>
        <Input id="upload-author" name="authorAttribution" />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="upload-vis">Visibility</Label>
        <select
          id="upload-vis"
          name="visibility"
          defaultValue="business_unit"
          className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
        >
          <option value="business_unit">{activeBusinessUnitName}</option>
          <option value="organization">Organization-wide</option>
          <option value="private">Private (only me)</option>
        </select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="upload-status">Initial approval status</Label>
        <select
          id="upload-status"
          name="status"
          defaultValue="draft"
          className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
        >
          <option value="draft">Draft</option>
          <option value="reviewed">Reviewed</option>
          <option value="approved">Approved</option>
        </select>
      </div>

      <div className="space-y-1.5 md:col-span-2">
        <Label htmlFor="upload-tags">Tags (comma separated)</Label>
        <Input id="upload-tags" name="tags" placeholder="solar, roi, discovery" />
      </div>

      <div className="space-y-1.5 md:col-span-2">
        <Label htmlFor="upload-desc">Description</Label>
        <Textarea id="upload-desc" name="description" />
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive md:col-span-2">
          {error}
        </p>
      ) : null}

      {result ? (
        <div role="status" className="space-y-1 rounded-md border bg-muted/40 p-3 text-xs md:col-span-2">
          <p className="font-medium">
            Document ingested and processed ({result.chunksCreated} chunks created).
          </p>
          <p>
            Storage: {result.storageSaved ? "Saved to private bucket" : "Text stored in DB only"}
            {" • "}
            Embeddings: {result.embedded ? "Generated" : "Not generated"}
          </p>
          {result.storageWarning ? <p className="text-muted-foreground">{result.storageWarning}</p> : null}
          {result.embeddingError ? <p className="text-destructive">{result.embeddingError}</p> : null}
        </div>
      ) : null}

      <Button type="submit" disabled={uploading} className="md:w-fit">
        {uploading ? "Validating & processing..." : "Upload & process document"}
      </Button>
    </form>
  );
}

function SourcesSection({
  sources,
  canApprove,
}: {
  sources: KnowledgeWorkspaceProps["sources"];
  canApprove: boolean;
}) {
  const [state, action, pending] = useActionState<KnowledgeActionState, FormData>(
    createKnowledgeSourceAction,
    {},
  );
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState("");

  async function importCurated() {
    setImporting(true);
    setImportMsg("");
    const res = await importPhase3ExternalReferencesAction();
    setImportMsg(res.success ?? res.error ?? "");
    setImporting(false);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">External & Internal Knowledge Sources</h2>
          <p className="text-xs text-muted-foreground">
            External YouTube channels and videos are stored as attributed metadata links only — restricted sites are never scraped.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={importCurated} disabled={importing}>
          {importing ? "Importing..." : "Import recommended sales creators & videos"}
        </Button>
      </div>

      {importMsg ? <p role="status" className="text-xs text-muted-foreground">{importMsg}</p> : null}

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          {sources.length === 0 ? (
            <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
              No sources registered yet. Import recommended creators or add a custom source.
            </div>
          ) : (
            sources.map((src) => (
              <article key={src.id} className="space-y-1.5 rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline">{src.source_type}</Badge>
                      {src.is_ai_summary ? (
                        <Badge variant="secondary">Internally generated summary</Badge>
                      ) : null}
                    </div>
                    <h3 className="mt-1 font-medium">{src.title}</h3>
                  </div>
                  {canApprove ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => deleteKnowledgeSourceAction(src.id)}
                    >
                      Delete
                    </Button>
                  ) : null}
                </div>
                {src.author_attribution ? (
                  <p className="text-xs text-muted-foreground">Attribution: {src.author_attribution}</p>
                ) : null}
                {src.url ? (
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block truncate text-xs underline"
                  >
                    {src.url}
                  </a>
                ) : null}
                {src.license_or_access_note ? (
                  <p className="text-xs text-muted-foreground">{src.license_or_access_note}</p>
                ) : null}
                {src.summary ? (
                  <p className="rounded bg-muted/40 p-2 text-xs">{src.summary}</p>
                ) : null}
              </article>
            ))
          )}
        </div>

        <form action={action} className="space-y-3 rounded-lg border bg-card p-4">
          <h3 className="text-sm font-semibold">Add external or internal source</h3>
          <div className="space-y-1.5">
            <Label htmlFor="src-title">Title</Label>
            <Input id="src-title" name="title" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="src-url">URL</Label>
            <Input id="src-url" name="url" type="url" placeholder="https://..." />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="src-author">Author / attribution</Label>
            <Input id="src-author" name="authorAttribution" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="src-type">Source type</Label>
            <select
              id="src-type"
              name="sourceType"
              defaultValue="external_reference"
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
            >
              <option value="external_reference">External reference</option>
              <option value="internal">Internal</option>
              <option value="user_document">User document</option>
              <option value="transcript">User-provided transcript</option>
              <option value="case_study">Case study</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="src-note">License / access note</Label>
            <Textarea id="src-note" name="licenseOrAccessNote" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="src-summary">Original summary / key takeaways</Label>
            <Textarea id="src-summary" name="summary" />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" name="isAiSummary" />
            Summary is AI-assisted (distinguish from original source material)
          </label>
          <ActionState state={state} />
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "Saving..." : "Save source"}
          </Button>
        </form>
      </div>
    </div>
  );
}

function JobsSection({
  jobs,
  documents,
}: {
  jobs: KnowledgeWorkspaceProps["jobs"];
  documents: KnowledgeDocumentRow[];
}) {
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const docTitleMap = new Map(documents.map((d) => [d.id, d.title]));

  async function retryJob(jobId: string) {
    setRetryingId(jobId);
    setMsg("");
    const res = await fetch(`/api/knowledge/jobs/${jobId}/retry`, {
      method: "POST",
    });
    const body = await res.json().catch(() => ({ error: "Retry failed." }));
    if (!res.ok) {
      setMsg(body.error ?? "Retry failed.");
    } else {
      setMsg(
        `Job re-processed (${body.chunksCreated} chunks${body.embedded ? ", embeddings generated" : ""}). Refresh to view updated history.`,
      );
    }
    setRetryingId(null);
  }

  return (
    <div className="space-y-4">
      {msg ? <p role="status" className="text-sm">{msg}</p> : null}
      {jobs.length === 0 ? (
        <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
          No document processing jobs recorded yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[780px] text-sm">
            <thead className="border-b bg-muted/40">
              <tr>
                <th className="px-4 py-3 text-left">Document</th>
                <th className="px-4 py-3 text-left">Status / Stage</th>
                <th className="px-4 py-3 text-left">Chunks</th>
                <th className="px-4 py-3 text-left">Embeddings</th>
                <th className="px-4 py-3 text-left">Retries</th>
                <th className="px-4 py-3 text-left">Error / Notes</th>
                <th className="px-4 py-3 text-left">Action</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id} className="border-b last:border-0">
                  <td className="px-4 py-3 font-medium">
                    {docTitleMap.get(job.document_id) ?? job.document_id.slice(0, 8)}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={job.status === "completed" ? "secondary" : "outline"}>
                      {job.status}
                    </Badge>{" "}
                    <span className="text-xs text-muted-foreground">{job.stage ?? ""}</span>
                  </td>
                  <td className="px-4 py-3">{job.chunks_created ?? 0}</td>
                  <td className="px-4 py-3 text-xs">
                    {job.embedding_model
                      ? `${job.embedding_model} (${job.embedding_tokens ?? 0} tok)`
                      : "None"}
                  </td>
                  <td className="px-4 py-3">
                    {job.retry_count}/{job.max_retries ?? 3}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {job.error_message ?? "-"}
                  </td>
                  <td className="px-4 py-3">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={retryingId === job.id}
                      onClick={() => retryJob(job.id)}
                    >
                      {retryingId === job.id ? "Retrying..." : "Re-process"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function SettingsSection({
  settings,
  aiStatus,
  canApprove,
}: {
  settings: KnowledgeWorkspaceProps["settings"];
  aiStatus: KnowledgeWorkspaceProps["aiStatus"];
  canApprove: boolean;
}) {
  const [state, action, pending] = useActionState<KnowledgeActionState, FormData>(
    updateKnowledgeSettingsAction,
    {},
  );

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="space-y-3 rounded-lg border bg-card p-5">
        <h2 className="text-sm font-semibold">Server Provider & Infrastructure Status</h2>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between border-b pb-2">
            <dt className="text-muted-foreground">AI Chat Provider</dt>
            <dd>{aiStatus.chatConfigured ? `${aiStatus.chatModel} (${aiStatus.chatBaseUrlHost})` : "Not configured"}</dd>
          </div>
          <div className="flex justify-between border-b pb-2">
            <dt className="text-muted-foreground">Embedding Provider</dt>
            <dd>{aiStatus.embeddingConfigured ? `${aiStatus.embeddingModel} (${aiStatus.embeddingDimensions}d)` : "Not configured"}</dd>
          </div>
          <div className="flex justify-between border-b pb-2">
            <dt className="text-muted-foreground">Malware Scanner Hook</dt>
            <dd>{aiStatus.malwareScannerConfigured ? "Configured" : "Built-in signature check only"}</dd>
          </div>
        </dl>
        <p className="text-xs text-muted-foreground">
          API secrets stay strictly server-side in environment variables and are never stored in the database or browser.
        </p>
      </section>

      <form action={action} className="space-y-3 rounded-lg border bg-card p-5">
        <h2 className="text-sm font-semibold">RAG Chunking & Retrieval Settings</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="set-model">Preferred embedding model</Label>
            <Input id="set-model" name="embeddingModel" defaultValue={settings.embedding_model} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="set-dims">Vector dimensions</Label>
            <Input id="set-dims" name="embeddingDimensions" type="number" defaultValue={settings.embedding_dimensions} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="set-chunk">Chunk size (chars)</Label>
            <Input id="set-chunk" name="chunkSize" type="number" defaultValue={settings.chunk_size} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="set-overlap">Chunk overlap (chars)</Label>
            <Input id="set-overlap" name="chunkOverlap" type="number" defaultValue={settings.chunk_overlap} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="set-maxk">Max retrieved chunks</Label>
            <Input id="set-maxk" name="maxRetrievalChunks" type="number" defaultValue={settings.max_retrieval_chunks} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="set-thresh">Similarity threshold (0–1)</Label>
            <Input id="set-thresh" name="similarityThreshold" type="number" step="0.05" defaultValue={settings.similarity_threshold} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="set-maxmb">Max upload size (MB)</Label>
            <Input id="set-maxmb" name="maxFileSizeMb" type="number" defaultValue={settings.max_file_size_mb} />
          </div>
        </div>
        <ActionState state={state} />
        <Button type="submit" disabled={!canApprove || pending}>
          {pending ? "Saving..." : canApprove ? "Save settings" : "Manager/Admin role required"}
        </Button>
      </form>
    </div>
  );
}

function ActionState({ state }: { state: KnowledgeActionState }) {
  if (state.error) {
    return (
      <p role="alert" className="text-xs text-destructive">
        {state.error}
      </p>
    );
  }
  if (state.success) {
    return (
      <p role="status" className="text-xs">
        {state.success}
      </p>
    );
  }
  return null;
}
