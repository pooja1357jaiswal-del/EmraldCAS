"use client";

import { useActionState, useState } from "react";
import {
  createObjectionAction,
  createSalesPlaybookAction,
  createSalesTemplateAction,
  seedInitialObjectionsAction,
  seedStarter4CsPlaybooksAction,
  transitionObjectionStatusAction,
  transitionPlaybookStatusAction,
  transitionTemplateStatusAction,
  updateObjectionAction,
  updateSalesPlaybookAction,
  type KnowledgeActionState,
} from "@/app/(dashboard)/knowledge-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  FOUR_CS_STAGES,
  OBJECTION_CATEGORIES,
  TEMPLATE_CHANNELS,
} from "@/lib/knowledge/constants";
import type {
  ObjectionRow,
  SalesPlaybookRow,
  SalesTemplateRow,
  ServiceOption,
} from "./types";

export function PlaybooksSection({
  playbooks,
  activeBusinessUnitName,
  canApprove,
}: {
  playbooks: SalesPlaybookRow[];
  activeBusinessUnitName: string;
  canApprove: boolean;
}) {
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [editing, setEditing] = useState<SalesPlaybookRow | null>(null);
  const [seedMsg, setSeedMsg] = useState("");
  const [seeding, setSeeding] = useState(false);

  const boundUpdate = editing
    ? updateSalesPlaybookAction.bind(null, editing.id)
    : createSalesPlaybookAction;
  const [state, action, pending] = useActionState<KnowledgeActionState, FormData>(
    boundUpdate,
    {},
  );

  const filtered = playbooks.filter(
    (pb) => stageFilter === "all" || pb.four_cs_stage === stageFilter,
  );

  async function handleSeedStarter() {
    setSeeding(true);
    setSeedMsg("");
    const res = await seedStarter4CsPlaybooksAction();
    setSeedMsg(res.success ?? res.error ?? "");
    setSeeding(false);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">4Cs Sales Playbooks</h2>
          <p className="text-xs text-muted-foreground">
            Connection → Consumption → Conversation → Conversion for {activeBusinessUnitName}.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={handleSeedStarter} disabled={seeding}>
          {seeding ? "Loading..." : "Load 4Cs starter templates (draft)"}
        </Button>
      </div>

      {seedMsg ? <p role="status" className="text-xs text-muted-foreground">{seedMsg}</p> : null}

      <div className="flex flex-wrap gap-1.5">
        <Button
          type="button"
          size="sm"
          variant={stageFilter === "all" ? "default" : "outline"}
          onClick={() => setStageFilter("all")}
        >
          All stages ({playbooks.length})
        </Button>
        {FOUR_CS_STAGES.map((stage) => (
          <Button
            key={stage.value}
            type="button"
            size="sm"
            variant={stageFilter === stage.value ? "default" : "outline"}
            onClick={() => setStageFilter(stage.value)}
          >
            {stage.label}
          </Button>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_400px]">
        <div className="space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
              No playbooks match this stage yet. Create one or load starter templates.
            </div>
          ) : (
            filtered.map((pb) => (
              <article key={pb.id} className="space-y-2.5 rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{pb.four_cs_stage}</Badge>
                      <Badge variant={pb.status === "approved" ? "secondary" : "outline"}>
                        {pb.status}
                      </Badge>
                    </div>
                    <h3 className="mt-1.5 font-medium">{pb.title}</h3>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button type="button" size="sm" variant="outline" onClick={() => setEditing(pb)}>
                      Edit
                    </Button>
                    {canApprove && pb.status !== "approved" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => transitionPlaybookStatusAction(pb.id, "approved")}
                      >
                        Approve
                      </Button>
                    ) : null}
                    {canApprove && pb.status !== "archived" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => transitionPlaybookStatusAction(pb.id, "archived")}
                      >
                        Archive
                      </Button>
                    ) : null}
                  </div>
                </div>
                {pb.objective ? <p className="text-sm">{pb.objective}</p> : null}
                {pb.target_audience ? (
                  <p className="text-xs text-muted-foreground">
                    <strong>Audience:</strong> {pb.target_audience}
                  </p>
                ) : null}
                {pb.when_to_use ? (
                  <p className="text-xs text-muted-foreground">
                    <strong>When to use:</strong> {pb.when_to_use}
                  </p>
                ) : null}
                {Array.isArray(pb.steps) && pb.steps.length > 0 ? (
                  <div className="text-xs">
                    <p className="font-medium">Execution steps:</p>
                    <ol className="mt-1 list-decimal space-y-0.5 pl-4">
                      {pb.steps.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ol>
                  </div>
                ) : null}
                {Array.isArray(pb.example_scripts) && pb.example_scripts.length > 0 ? (
                  <div className="rounded bg-muted/50 p-2.5 text-xs">
                    <p className="font-medium">Example scripts:</p>
                    {pb.example_scripts.map((sc, i) => (
                      <p key={i} className="mt-1 whitespace-pre-wrap">{sc}</p>
                    ))}
                  </div>
                ) : null}
              </article>
            ))
          )}
        </div>

        <form key={editing?.id ?? "new-playbook"} action={action} className="space-y-3 rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">
              {editing ? "Edit playbook" : "Create sales playbook"}
            </h3>
            {editing ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
                Cancel edit
              </Button>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pb-title">Title</Label>
            <Input id="pb-title" name="title" defaultValue={editing?.title ?? ""} required />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pb-stage">4Cs stage</Label>
              <select
                id="pb-stage"
                name="fourCsStage"
                defaultValue={editing?.four_cs_stage ?? "connection"}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                {FOUR_CS_STAGES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pb-status">Status</Label>
              <select
                id="pb-status"
                name="status"
                defaultValue={editing?.status ?? "draft"}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="draft">Draft</option>
                <option value="reviewed">Reviewed</option>
                <option value="approved">Approved</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pb-visibility">Scope</Label>
            <select
              id="pb-visibility"
              name="visibility"
              defaultValue={editing?.visibility ?? "business_unit"}
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
            >
              <option value="business_unit">Active business unit ({activeBusinessUnitName})</option>
              <option value="organization">Organization-wide</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pb-obj">Objective</Label>
            <Textarea id="pb-obj" name="objective" defaultValue={editing?.objective ?? ""} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pb-aud">Target audience</Label>
            <Input id="pb-aud" name="targetAudience" defaultValue={editing?.target_audience ?? ""} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pb-when">When to use</Label>
            <Input id="pb-when" name="whenToUse" defaultValue={editing?.when_to_use ?? ""} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pb-steps">Step-by-step execution (one step per line)</Label>
            <Textarea
              id="pb-steps"
              name="steps"
              defaultValue={Array.isArray(editing?.steps) ? editing.steps.join("\n") : ""}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pb-scripts">Example scripts (one per line)</Label>
            <Textarea
              id="pb-scripts"
              name="exampleScripts"
              defaultValue={Array.isArray(editing?.example_scripts) ? editing.example_scripts.join("\n") : ""}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pb-mistakes">Common mistakes (one per line)</Label>
            <Textarea
              id="pb-mistakes"
              name="commonMistakes"
              defaultValue={Array.isArray(editing?.common_mistakes) ? editing.common_mistakes.join("\n") : ""}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pb-criteria">Success criteria (one per line)</Label>
            <Textarea
              id="pb-criteria"
              name="successCriteria"
              defaultValue={Array.isArray(editing?.success_criteria) ? editing.success_criteria.join("\n") : ""}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pb-sources">Source references (one per line)</Label>
            <Textarea
              id="pb-sources"
              name="sourceReferences"
              defaultValue={Array.isArray(editing?.source_references) ? editing.source_references.join("\n") : ""}
            />
          </div>
          {state.error ? <p role="alert" className="text-xs text-destructive">{state.error}</p> : null}
          {state.success ? <p role="status" className="text-xs">{state.success}</p> : null}
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "Saving..." : editing ? "Update playbook" : "Create playbook"}
          </Button>
        </form>
      </div>
    </div>
  );
}

export function ObjectionsSection({
  objections,
  services,
  activeBusinessUnitName,
  canApprove,
}: {
  objections: ObjectionRow[];
  services: ServiceOption[];
  activeBusinessUnitName: string;
  canApprove: boolean;
}) {
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [editing, setEditing] = useState<ObjectionRow | null>(null);
  const [seedMsg, setSeedMsg] = useState("");
  const [seeding, setSeeding] = useState(false);

  const boundAction = editing
    ? updateObjectionAction.bind(null, editing.id)
    : createObjectionAction;
  const [state, action, pending] = useActionState<KnowledgeActionState, FormData>(
    boundAction,
    {},
  );

  const serviceNameMap = new Map(services.map((s) => [s.id, s.name]));
  const filtered = objections.filter(
    (item) => categoryFilter === "all" || item.category === categoryFilter,
  );

  async function handleSeedObjections() {
    setSeeding(true);
    setSeedMsg("");
    const res = await seedInitialObjectionsAction();
    setSeedMsg(res.success ?? res.error ?? "");
    setSeeding(false);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Objection-Handling Intelligence</h2>
          <p className="text-xs text-muted-foreground">
            Ethical, discovery-led objection responses for {activeBusinessUnitName} (no deceptive scarcity).
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={handleSeedObjections} disabled={seeding}>
          {seeding ? "Loading..." : "Load 11 initial objection categories (draft)"}
        </Button>
      </div>

      {seedMsg ? <p role="status" className="text-xs text-muted-foreground">{seedMsg}</p> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor="obj-cat-filter" className="text-xs">Filter category:</Label>
        <select
          id="obj-cat-filter"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-8 rounded-md border border-input bg-background px-2.5 text-xs"
        >
          <option value="all">All categories ({objections.length})</option>
          {OBJECTION_CATEGORIES.map((cat) => (
            <option key={cat.value} value={cat.value}>{cat.label}</option>
          ))}
        </select>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
              No objections in this category yet.
            </div>
          ) : (
            filtered.map((item) => (
              <article key={item.id} className="space-y-2 rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline">{item.category}</Badge>
                      <Badge variant={item.status === "approved" ? "secondary" : "outline"}>
                        {item.status}
                      </Badge>
                      {item.relevant_service_id ? (
                        <Badge variant="outline">
                          Service: {serviceNameMap.get(item.relevant_service_id) ?? "Linked"}
                        </Badge>
                      ) : null}
                    </div>
                    <h3 className="mt-1.5 font-medium">&ldquo;{item.objection}&rdquo;</h3>
                  </div>
                  <div className="flex gap-1.5">
                    <Button type="button" size="sm" variant="outline" onClick={() => setEditing(item)}>
                      Edit
                    </Button>
                    {canApprove && item.status !== "approved" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => transitionObjectionStatusAction(item.id, "approved")}
                      >
                        Approve
                      </Button>
                    ) : null}
                  </div>
                </div>
                {item.underlying_concern ? (
                  <p className="text-xs text-muted-foreground">
                    <strong>Underlying concern:</strong> {item.underlying_concern}
                  </p>
                ) : null}
                {item.recommended_response ? (
                  <p className="text-sm">{item.recommended_response}</p>
                ) : null}
                {item.follow_up_question ? (
                  <p className="text-xs">
                    <strong>Follow-up question:</strong> {item.follow_up_question}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                  {item.supporting_framework ? (
                    <span>Framework: {item.supporting_framework}</span>
                  ) : null}
                  {item.source_reference ? (
                    <span>Source: {item.source_reference}</span>
                  ) : null}
                </div>
              </article>
            ))
          )}
        </div>

        <form key={editing?.id ?? "new-objection"} action={action} className="space-y-3 rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">
              {editing ? "Edit objection response" : "Add objection response"}
            </h3>
            {editing ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
                Cancel
              </Button>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="obj-category">Category</Label>
            <select
              id="obj-category"
              name="category"
              defaultValue={editing?.category ?? "too_expensive"}
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
            >
              {OBJECTION_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="obj-text">Objection</Label>
            <Input id="obj-text" name="objection" defaultValue={editing?.objection ?? ""} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="obj-concern">Underlying possible concern</Label>
            <Textarea id="obj-concern" name="underlyingConcern" defaultValue={editing?.underlying_concern ?? ""} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="obj-resp">Recommended response</Label>
            <Textarea id="obj-resp" name="recommendedResponse" defaultValue={editing?.recommended_response ?? ""} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="obj-followup">Follow-up question</Label>
            <Input id="obj-followup" name="followUpQuestion" defaultValue={editing?.follow_up_question ?? ""} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="obj-framework">Supporting framework</Label>
            <Input id="obj-framework" name="supportingFramework" defaultValue={editing?.supporting_framework ?? ""} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="obj-service">Relevant service (optional)</Label>
            <select
              id="obj-service"
              name="relevantServiceId"
              defaultValue={editing?.relevant_service_id ?? ""}
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
            >
              <option value="">Any / Business unit general</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="obj-source">Source reference</Label>
            <Input id="obj-source" name="sourceReference" defaultValue={editing?.source_reference ?? ""} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="obj-status">Approval status</Label>
            <select
              id="obj-status"
              name="status"
              defaultValue={editing?.status ?? "draft"}
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
            >
              <option value="draft">Draft</option>
              <option value="reviewed">Reviewed</option>
              <option value="approved">Approved</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          {state.error ? <p role="alert" className="text-xs text-destructive">{state.error}</p> : null}
          {state.success ? <p role="status" className="text-xs">{state.success}</p> : null}
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "Saving..." : editing ? "Update objection" : "Save objection"}
          </Button>
        </form>
      </div>
    </div>
  );
}

export function TemplatesSection({
  templates,
  canApprove,
}: {
  templates: SalesTemplateRow[];
  canApprove: boolean;
}) {
  const [channelFilter, setChannelFilter] = useState("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [state, action, pending] = useActionState<KnowledgeActionState, FormData>(
    createSalesTemplateAction,
    {},
  );

  const filtered = templates.filter(
    (t) => channelFilter === "all" || t.channel === channelFilter,
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant={channelFilter === "all" ? "default" : "outline"}
          onClick={() => setChannelFilter("all")}
        >
          All channels ({templates.length})
        </Button>
        {TEMPLATE_CHANNELS.map((ch) => (
          <Button
            key={ch.value}
            type="button"
            size="sm"
            variant={channelFilter === ch.value ? "default" : "outline"}
            onClick={() => setChannelFilter(ch.value)}
          >
            {ch.label}
          </Button>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
              No message templates yet. Create WhatsApp, email, LinkedIn, or call scripts on the right.
            </div>
          ) : (
            filtered.map((tpl) => (
              <article key={tpl.id} className="space-y-2 rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline">{tpl.channel}</Badge>
                      {tpl.four_cs_stage ? (
                        <Badge variant="outline">{tpl.four_cs_stage}</Badge>
                      ) : null}
                      <Badge variant={tpl.status === "approved" ? "secondary" : "outline"}>
                        {tpl.status}
                      </Badge>
                    </div>
                    <h3 className="mt-1.5 font-medium">{tpl.title}</h3>
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await navigator.clipboard.writeText(tpl.template_text);
                        setCopiedId(tpl.id);
                        setTimeout(() => setCopiedId(null), 2000);
                      }}
                    >
                      {copiedId === tpl.id ? "Copied" : "Copy"}
                    </Button>
                    {canApprove && tpl.status !== "approved" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => transitionTemplateStatusAction(tpl.id, "approved")}
                      >
                        Approve
                      </Button>
                    ) : null}
                  </div>
                </div>
                <pre className="whitespace-pre-wrap rounded bg-muted/50 p-3 font-sans text-sm">
                  {tpl.template_text}
                </pre>
                {Array.isArray(tpl.variables) && tpl.variables.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {tpl.variables.map((v) => (
                      <Badge key={v} variant="outline" className="text-[11px]">
                        {`{{${v}}}`}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </article>
            ))
          )}
        </div>

        <form action={action} className="space-y-3 rounded-lg border bg-card p-4">
          <h3 className="text-sm font-semibold">Create message template</h3>
          <div className="space-y-1.5">
            <Label htmlFor="tpl-title">Title</Label>
            <Input id="tpl-title" name="title" required />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="tpl-channel">Channel</Label>
              <select
                id="tpl-channel"
                name="channel"
                defaultValue="whatsapp"
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                {TEMPLATE_CHANNELS.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tpl-stage">4Cs stage</Label>
              <select
                id="tpl-stage"
                name="fourCsStage"
                defaultValue="connection"
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="">None</option>
                {FOUR_CS_STAGES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tpl-body">Template body (use {"{{variable_name}}"})</Label>
            <Textarea
              id="tpl-body"
              name="templateText"
              className="min-h-32"
              placeholder="Hi {{contact_name}}, noticed {{business_name}}..."
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tpl-source">Source reference</Label>
            <Input id="tpl-source" name="sourceReference" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tpl-status">Status</Label>
            <select
              id="tpl-status"
              name="status"
              defaultValue="draft"
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
            >
              <option value="draft">Draft</option>
              <option value="reviewed">Reviewed</option>
              <option value="approved">Approved</option>
            </select>
          </div>
          {state.error ? <p role="alert" className="text-xs text-destructive">{state.error}</p> : null}
          {state.success ? <p role="status" className="text-xs">{state.success}</p> : null}
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "Saving..." : "Save template"}
          </Button>
        </form>
      </div>
    </div>
  );
}
