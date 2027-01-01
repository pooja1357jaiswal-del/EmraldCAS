import type { ChannelProviderStatus } from "../../types";
import type {
  OutreachChannelProvider,
  ProviderSendResult,
} from "../types";

export class LinkedInOutreachProvider implements OutreachChannelProvider {
  readonly channel = "linkedin" as const;

  getStatus(): ChannelProviderStatus {
    const token = process.env.LINKEDIN_ACCESS_TOKEN?.trim() || "";
    const configured = Boolean(token);

    return {
      channel: "linkedin",
      providerName: configured ? "linkedin_authorized_api" : "linkedin_manual",
      displayName: "LinkedIn (Authorized / Manual Workflow)",
      configured,
      connectionStatus: configured ? "configured" : "not_configured",
      capabilities: {
        canSendAutomated: false,
        supportsWebhooks: false,
        supportsDeliveryReceipts: false,
        supportsInboundReplies: false,
        manualCopyFallback: true,
        notes:
          "LinkedIn prohibits unauthorized automated scraping, connection requests, and cold DM automation. Prepare approved drafts here and copy/send manually in LinkedIn unless an official LinkedIn partner messaging API is authorized.",
      },
      senderIdentity: null,
      webhookEndpoint: "/api/outreach/webhooks/linkedin",
      missingEnvVars: configured ? [] : ["LINKEDIN_ACCESS_TOKEN"],
    };
  }

  async verifyConnection(): Promise<{ ok: boolean; detail: string }> {
    const token = process.env.LINKEDIN_ACCESS_TOKEN?.trim() || "";
    if (!token) {
      return {
        ok: false,
        detail:
          "No LINKEDIN_ACCESS_TOKEN configured. Use approved manual copy & send workflow in LinkedIn.",
      };
    }
    try {
      const res = await fetch("https://api.linkedin.com/v2/userinfo", {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      });
      return res.ok
        ? { ok: true, detail: "LinkedIn OAuth profile verified (automated cold messaging remains disabled by policy)." }
        : { ok: false, detail: `LinkedIn API returned HTTP ${res.status}.` };
    } catch (error) {
      return {
        ok: false,
        detail:
          error instanceof Error ? error.message : "LinkedIn check failed.",
      };
    }
  }

  async send(): Promise<ProviderSendResult> {
    return {
      ok: false,
      provider: "linkedin_manual",
      error:
        "Automated LinkedIn connection requests and cold messaging are not supported by policy. Copy the approved draft and mark it sent manually after sending in LinkedIn.",
      retryable: false,
    };
  }
}
