"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Play,
  RefreshCw,
  ShieldCheck,
  Workflow,
  XCircle,
} from "lucide-react";
import {
  checkN8nHealthAction,
  executeWorkflowAction,
  retryExecutionAction,
  saveN8nIntegrationAction,
  seedWorkflowCatalogAction,
  toggleWorkflowEnabledAction,
  updateWorkflowN8nIdAction,
  type AutomationActionState,
} from "@/app/(dashboard)/automation-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { N8nConfigStatus } from "@/lib/n8n/client";

type IntegrationRow = {
  base_url: string | null;
  webhook_callback_url: string | null;
  enabled: boolean;
  last_health_check_at: string | null;
  last_health_status: string;
  last_health_error: string | null;
} | null;

type WorkflowRow = {
  id: string;
  workflow_key: string;
  name: string;
  description: string | null;
  category: string;
  trigger_type: string;
  n8n_workflow_id: string | null;
  enabled: boolean;
  last_execution_at: string | null;
  last_status: string | null;
  last_error: string | null;
};

type ExecutionRow = {
  id: string;
  workflow_id: string;
  idempotency_key: string;
  status: string;
  attempt_count: number;
  max_attempts: number;
  error_message: string | null;
  started_at: string;
};

export function AutomationWorkspace({
  n8nConfig,
  integration,
  workflows,
  executions,
  pendingApprovalsCount,
  canManage,
}: {
  n8nConfig: N8nConfigStatus;
  integration: IntegrationRow;
  workflows: WorkflowRow[];
  executions: ExecutionRow[];
  pendingApprovalsCount: number;
  canManage: boolean;
}) {
  const [tab, setTab] = useState<"catalog" | "executions" | "settings">("catalog");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mappingDrafts, setMappingDrafts] = useState<Record<string, string>>({});

  const [saveState, saveAction, saving] = useActionState<AutomationActionState, FormData>(
    saveN8nIntegrationAction,
    {},
  );

  const wfMap = new Map(workflows.map((w) => [w.id, w.name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            n8n Automation Engine & Workflow Catalog
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Backend-governed n8n orchestration. Next.js & Supabase remain the authority for auth, approvals, and financial records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href="/outreach?section=approvals">
              <ShieldCheck className="mr-1.5 size-4" />
              Approval Queue ({pendingApprovalsCount})
            </Link>
          </Button>
          {canManage ? (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const res = await seedWorkflowCatalogAction();
                setFeedback(res.error ?? res.success ?? null);
                setBusy(false);
              }}
            >
              Sync 14-Workflow Catalog
            </Button>
          ) : null}
        </div>
      </div>

      {/* n8n Connection Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card/80 p-4">
        <div className="flex items-center gap-3">
          {n8nConfig.configured && integration?.last_health_status === "connected" ? (
            <CheckCircle2 className="size-5 text-emerald-400" />
          ) : (
            <XCircle className="size-5 text-amber-400" />
          )}
          <div className="text-xs">
            <p className="text-sm font-semibold">
              n8n Server Status:{" "}
              {!n8nConfig.configured
                ? "Disconnected (Server credentials not configured)"
                : integration?.last_health_status ?? "Configured"}
            </p>
            <p className="text-muted-foreground">
              {!n8nConfig.configured
                ? `Missing server env vars: ${n8nConfig.missingEnvVars.join(", ")}. Set them in .env.local.`
                : integration?.last_health_error || `Target: ${n8nConfig.baseUrlDisplay}`}
            </p>
          </div>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const res = await checkN8nHealthAction();
            setFeedback(res.error ?? res.success ?? null);
            setBusy(false);
          }}
        >
          <RefreshCw className="mr-1.5 size-3.5" /> Test Connection
        </Button>
      </div>

      {feedback ? (
        <div className="flex items-center justify-between rounded-lg border bg-card px-4 py-2 text-xs">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-muted-foreground">
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-1 border-b">
        {[
          { id: "catalog", label: `Workflow Catalog (${workflows.length})` },
          { id: "executions", label: `Execution History (${executions.length})` },
          { id: "settings", label: "n8n Integration Settings" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`border-b-2 px-3.5 py-2 text-sm font-medium ${
              tab === t.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "catalog" ? (
        workflows.length === 0 ? (
          <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
            No workflows registered yet. Click <strong>Sync 14-Workflow Catalog</strong> above to initialize all 14 workflows.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {workflows.map((wf) => (
              <div key={wf.id} className="space-y-3 rounded-xl border bg-card/80 p-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Workflow className="size-4 text-primary" />
                      <h2 className="text-sm font-semibold">{wf.name}</h2>
                    </div>
                    <p className="mt-1 text-muted-foreground">{wf.description}</p>
                  </div>
                  <Badge variant="outline">{wf.category}</Badge>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="capitalize">{wf.trigger_type}</Badge>
                  {wf.last_status ? (
                    <Badge variant="outline" className="capitalize">{wf.last_status}</Badge>
                  ) : null}
                </div>

                {canManage ? (
                  <div className="flex items-center gap-2">
                    <Input
                      placeholder="n8n Workflow ID"
                      value={mappingDrafts[wf.id] ?? wf.n8n_workflow_id ?? ""}
                      onChange={(e) =>
                        setMappingDrafts((prev) => ({ ...prev, [wf.id]: e.target.value }))
                      }
                      className="h-8 text-xs"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      onClick={async () => {
                        const res = await updateWorkflowN8nIdAction(
                          wf.id,
                          mappingDrafts[wf.id] ?? wf.n8n_workflow_id ?? "",
                        );
                        setFeedback(res.error ?? res.success ?? null);
                      }}
                    >
                      Save ID
                    </Button>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={busy || !wf.enabled}
                    onClick={async () => {
                      setBusy(true);
                      const res = await executeWorkflowAction(wf.id, "{}");
                      setFeedback(res.error ?? res.success ?? null);
                      setBusy(false);
                    }}
                  >
                    <Play className="mr-1 size-3" /> Run Now
                  </Button>
                  {canManage ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onClick={async () => {
                        const res = await toggleWorkflowEnabledAction(wf.id, !wf.enabled);
                        setFeedback(res.error ?? res.success ?? null);
                      }}
                    >
                      {wf.enabled ? "Disable" : "Enable"}
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )
      ) : null}

      {tab === "executions" ? (
        <div className="space-y-2 rounded-xl border bg-card/80 p-5 text-xs">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold">
            <Activity className="size-4 text-primary" /> Execution History
          </h2>
          {executions.length === 0 ? (
            <p className="text-muted-foreground">No workflow executions recorded yet.</p>
          ) : (
            executions.map((ex) => (
              <div key={ex.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5">
                <div>
                  <p className="font-medium">{wfMap.get(ex.workflow_id) ?? ex.workflow_id}</p>
                  <p className="text-muted-foreground">
                    Attempts: {ex.attempt_count}/{ex.max_attempts} · {new Date(ex.started_at).toLocaleString()}
                    {ex.error_message ? ` · ${ex.error_message}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="capitalize">{ex.status}</Badge>
                  {ex.status === "failed" && canManage ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={async () => {
                        const res = await retryExecutionAction(ex.id);
                        setFeedback(res.error ?? res.success ?? null);
                      }}
                    >
                      Retry
                    </Button>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}

      {tab === "settings" ? (
        <form action={saveAction} className="max-w-xl space-y-4 rounded-xl border bg-card/80 p-5 text-xs">
          <h2 className="text-sm font-semibold">n8n Instance Configuration</h2>
          <p className="text-muted-foreground">
            API keys (`N8N_API_KEY`) and webhook secrets (`N8N_WEBHOOK_SECRET`) are stored strictly in server environment variables and never persisted to the database.
          </p>
          {saveState.error ? <p className="text-destructive">{saveState.error}</p> : null}
          {saveState.success ? <p className="text-primary">{saveState.success}</p> : null}
          <div className="space-y-1">
            <Label className="text-xs">n8n Base URL</Label>
            <Input
              name="baseUrl"
              defaultValue={integration?.base_url ?? ""}
              placeholder="https://n8n.yourdomain.com"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Signed Webhook Endpoint (for n8n callbacks)</Label>
            <Input
              name="webhookCallbackUrl"
              defaultValue={integration?.webhook_callback_url ?? "/api/automation/webhooks/n8n"}
              readOnly
            />
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="enabled" defaultChecked={integration?.enabled ?? false} />
            Enable n8n workflow orchestration
          </label>
          <Button type="submit" size="sm" disabled={saving || !canManage}>
            {saving ? "Saving..." : "Save Configuration"}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
