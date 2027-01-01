import { listPaymentGatewayStatuses } from "../finance/gateways";
import { listCalendarProviderStatuses } from "../meetings/calendar-providers";
import { getN8nConfigStatus } from "../n8n/client";
import { listAllChannelProviderStatuses } from "../outreach/providers/registry";

export type IntegrationCategory =
  | "email"
  | "whatsapp"
  | "instagram"
  | "linkedin"
  | "voice"
  | "calendar"
  | "payments"
  | "automation"
  | "crm_data";

export interface UnifiedProviderAdapterInfo {
  providerKey: string;
  displayName: string;
  category: IntegrationCategory;
  authType: "oauth2" | "api_key" | "webhook" | "manual_assisted";
  configured: boolean;
  connectionStatus: "connected" | "disconnected" | "not_configured" | "manual_assisted";
  capabilities: string[];
  requiredScopesOrEnv: string[];
  notes: string;
}

export function listUnifiedProviderAdapters(): UnifiedProviderAdapterInfo[] {
  const channels = listAllChannelProviderStatuses();
  const calendars = listCalendarProviderStatuses();
  const payments = listPaymentGatewayStatuses();
  const n8n = getN8nConfigStatus();

  const items: UnifiedProviderAdapterInfo[] = [];

  for (const ch of channels) {
    items.push({
      providerKey: ch.channel,
      displayName:
        ch.channel === "email"
          ? "Email (Resend / SendGrid / Gmail / Outlook)"
          : ch.channel === "whatsapp"
            ? "WhatsApp Business Platform"
            : ch.channel === "instagram"
              ? "Instagram Messaging (Meta API)"
              : ch.channel === "linkedin"
                ? "LinkedIn (Authorized API / Assisted)"
                : "AI Voice & Telephony (Twilio / Vapi)",
      category: ch.channel,
      authType: ch.channel === "linkedin" ? "manual_assisted" : "api_key",
      configured: ch.configured,
      connectionStatus: ch.configured ? "disconnected" : "not_configured",
      capabilities: Object.entries(ch.capabilities)
        .filter(([, enabled]) => Boolean(enabled))
        .map(([cap]) => cap),
      requiredScopesOrEnv: ch.missingEnvVars,
      notes: ch.configured
        ? "Provider configured server-side. Run a live connection test to verify credentials."
        : "Configure provider credentials in .env.local.",
    });
  }

  for (const cal of calendars) {
    items.push({
      providerKey: cal.provider,
      displayName: cal.displayName,
      category: "calendar",
      authType: "oauth2",
      configured: cal.configured,
      connectionStatus: cal.configured ? "disconnected" : "not_configured",
      capabilities: ["read_busy_free", "create_event", "reschedule_event", "cancel_event"],
      requiredScopesOrEnv: cal.missingEnvVars,
      notes: cal.notes,
    });
  }

  for (const pay of payments) {
    items.push({
      providerKey: pay.provider,
      displayName: pay.displayName,
      category: "payments",
      authType: "api_key",
      configured: pay.configured,
      connectionStatus: pay.configured ? "disconnected" : "not_configured",
      capabilities: ["create_order", "verify_signature", "process_webhook", "refund"],
      requiredScopesOrEnv: pay.missingEnvVars,
      notes: pay.notes,
    });
  }

  items.push({
    providerKey: "n8n",
    displayName: "n8n Workflow Orchestration",
    category: "automation",
    authType: "api_key",
    configured: n8n.configured,
    connectionStatus: n8n.configured ? "disconnected" : "not_configured",
    capabilities: ["workflow_sync", "execute_with_retry", "signed_webhook"],
    requiredScopesOrEnv: n8n.missingEnvVars,
    notes: n8n.configured
      ? "Run Test Connection to verify authenticated reachability."
      : "Configure N8N_BASE_URL and N8N_API_KEY in .env.local.",
  });

  items.push({
    providerKey: "crm_csv_xlsx",
    displayName: "CRM Import / Export Adapter (CSV)",
    category: "crm_data",
    authType: "manual_assisted",
    configured: true,
    connectionStatus: "connected",
    capabilities: ["csv_import", "duplicate_detection", "field_mapping", "csv_export"],
    requiredScopesOrEnv: [],
    notes: "Built-in CRM CSV import/export with duplicate detection (/crm/import).",
  });

  return items;
}
