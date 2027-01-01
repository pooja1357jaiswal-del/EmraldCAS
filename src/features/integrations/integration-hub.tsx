"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Activity,
  CheckCircle2,
  MessagesSquare,
  PlugZap,
  RefreshCw,
  ShieldAlert,
  Webhook,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { UnifiedProviderAdapterInfo } from "@/lib/integrations/registry";

type ConnectionRow = {
  id: string;
  business_unit_id: string | null;
  provider_key: string;
  status: string;
  last_verified_at: string | null;
  last_error: string | null;
};

type WebhookRow = {
  id: string;
  provider_key: string;
  provider_event_id: string;
  event_type: string;
  signature_verified: boolean;
  replay_checked: boolean;
  status: string;
  retry_count: number;
  error_message: string | null;
  received_at: string;
};

type HealthLogRow = {
  id: string;
  provider_key: string;
  operation: string;
  status: string;
  duration_ms: number;
  error_message: string | null;
  created_at: string;
};

export function IntegrationHub({
  adapters,
  connections,
  webhookEvents,
  healthLogs,
  businessProfiles,
  canManage,
}: {
  adapters: UnifiedProviderAdapterInfo[];
  connections: ConnectionRow[];
  webhookEvents: WebhookRow[];
  healthLogs: HealthLogRow[];
  businessProfiles: Array<{ id: string; name: string }>;
  canManage: boolean;
}) {
  const [tab, setTab] = useState<"hub" | "webhooks" | "health" | "control_center">("hub");
  const [selectedBuId, setSelectedBuId] = useState<string>("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [localConnections, setLocalConnections] = useState(connections);

  const connMap = new Map(
    localConnections
      .filter((c) => (!selectedBuId ? !c.business_unit_id : c.business_unit_id === selectedBuId))
      .map((c) => [c.provider_key, c]),
  );

  async function runAction(action: "test_connection" | "disconnect", providerKey: string) {
    setBusyKey(providerKey);
    setFeedback(null);
    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          providerKey,
          businessUnitId: selectedBuId || null,
        }),
      });
      const json = await res.json();
      setFeedback(json.error ?? `Provider ${providerKey}: ${json.status}`);
      const listRes = await fetch("/api/integrations");
      if (listRes.ok) {
        const listJson = await listRes.json();
        setLocalConnections(listJson.connections ?? []);
      }
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Integration Hub & Omnichannel Infrastructure
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Server-side provider adapters, encrypted credential vault, signed webhooks, and health monitoring.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={selectedBuId}
            onChange={(e) => setSelectedBuId(e.target.value)}
            className="h-9 rounded-md border bg-background px-3"
          >
            <option value="">Organization-wide scope</option>
            {businessProfiles.map((bp) => (
              <option key={bp.id} value={bp.id}>Profile: {bp.name}</option>
            ))}
          </select>
        </div>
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
          { id: "hub", label: `Providers (${adapters.length})` },
          { id: "webhooks", label: `Webhook Events (${webhookEvents.length})` },
          { id: "health", label: `Health Logs (${healthLogs.length})` },
          { id: "control_center", label: "Communication Control Center" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`border-b-2 px-3.5 py-2 text-xs font-medium ${
              tab === t.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "hub" ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {adapters.map((adapter) => {
            const conn = connMap.get(adapter.providerKey);
            const isConnected =
              conn?.status === "connected" || adapter.connectionStatus === "connected";

            return (
              <article key={adapter.providerKey} className="space-y-3 rounded-xl border bg-card/80 p-5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {adapter.category} · {adapter.authType.replaceAll("_", " ")}
                    </p>
                    <h2 className="mt-0.5 text-sm font-semibold">{adapter.displayName}</h2>
                  </div>
                  {isConnected ? (
                    <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                      <CheckCircle2 className="mr-1 size-3" /> Connected
                    </Badge>
                  ) : (
                    <Badge variant="secondary">
                      <XCircle className="mr-1 size-3" /> {adapter.configured ? "Disconnected" : "Not configured"}
                    </Badge>
                  )}
                </div>

                <p className="text-muted-foreground">{adapter.notes}</p>

                {adapter.requiredScopesOrEnv.length > 0 ? (
                  <p className="font-mono text-[11px] text-amber-400">
                    Missing env: {adapter.requiredScopesOrEnv.join(", ")}
                  </p>
                ) : null}

                {conn?.last_error ? (
                  <p className="text-[11px] text-destructive">Last error: {conn.last_error}</p>
                ) : null}

                <div className="flex flex-wrap gap-1">
                  {adapter.capabilities.map((cap) => (
                    <Badge key={cap} variant="outline" className="text-[10px]">
                      {cap}
                    </Badge>
                  ))}
                </div>

                {canManage ? (
                  <div className="flex flex-wrap gap-2 border-t pt-3">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      disabled={busyKey === adapter.providerKey}
                      onClick={() => runAction("test_connection", adapter.providerKey)}
                    >
                      <RefreshCw className="mr-1 size-3" />
                      {busyKey === adapter.providerKey ? "Testing..." : "Test Connection"}
                    </Button>
                    {isConnected && adapter.providerKey !== "crm_csv_xlsx" ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs text-muted-foreground"
                        onClick={() => runAction("disconnect", adapter.providerKey)}
                      >
                        Disconnect
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : null}

      {tab === "webhooks" ? (
        <div className="space-y-2 rounded-xl border bg-card/80 p-5 text-xs">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold">
            <Webhook className="size-4 text-blue-400" /> Signed Webhook Events
          </h2>
          {webhookEvents.length === 0 ? (
            <p className="text-muted-foreground">
              No webhook events recorded yet. Endpoint: <code>POST /api/integrations/webhooks/[provider]</code>.
            </p>
          ) : (
            webhookEvents.map((ev) => (
              <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
                <div>
                  <p className="font-medium">{ev.provider_key} · {ev.event_type}</p>
                  <p className="text-muted-foreground">
                    ID: {ev.provider_event_id} · Sig: {ev.signature_verified ? "Verified" : "No"} · Retries: {ev.retry_count}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="capitalize">{ev.status}</Badge>
                  {canManage && ["failed", "dead_letter"].includes(ev.status) ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={async () => {
                        const res = await fetch(
                          `/api/integrations/webhooks/${ev.provider_key}?replay=true`,
                          {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ eventId: ev.id }),
                          },
                        );
                        const json = await res.json();
                        setFeedback(json.error ?? "Webhook event replayed.");
                      }}
                    >
                      Replay
                    </Button>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}

      {tab === "health" ? (
        <div className="space-y-2 rounded-xl border bg-card/80 p-5 text-xs">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold">
            <Activity className="size-4 text-blue-400" /> Integration Health Logs
          </h2>
          {healthLogs.length === 0 ? (
            <p className="text-muted-foreground">Run Test Connection on any provider to record health checks.</p>
          ) : (
            healthLogs.map((log) => (
              <div key={log.id} className="flex items-center justify-between rounded border px-3 py-2">
                <div>
                  <p className="font-medium">{log.provider_key} — {log.operation}</p>
                  <p className="text-muted-foreground">
                    {log.duration_ms}ms · {new Date(log.created_at).toLocaleString()}
                    {log.error_message ? ` · ${log.error_message}` : ""}
                  </p>
                </div>
                <Badge variant="outline" className="capitalize">{log.status}</Badge>
              </div>
            ))
          )}
        </div>
      ) : null}

      {tab === "control_center" ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 text-xs">
          {[
            { title: "Omnichannel Inbox", desc: "Unified prospect replies, intent, and objections", href: "/conversations", icon: MessagesSquare },
            { title: "Outreach & Approval Queue", desc: "Human-approved outbound emails, WhatsApp, LinkedIn, IG", href: "/outreach", icon: PlugZap },
            { title: "CRM Import / Export", desc: "CSV import with field mapping & duplicate detection", href: "/crm/import", icon: ShieldAlert },
            { title: "n8n Automation", desc: "Orchestrate workflows across connected providers", href: "/automation", icon: Webhook },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.title}
                href={card.href}
                className="rounded-xl border bg-card/80 p-5 hover:border-blue-500/40 transition-colors"
              >
                <Icon className="size-5 text-blue-400 mb-2" />
                <p className="text-sm font-semibold">{card.title}</p>
                <p className="mt-1 text-muted-foreground">{card.desc}</p>
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
