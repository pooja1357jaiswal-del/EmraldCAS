import type { ChannelProviderStatus } from "../../types";
import {
  providerFetchWithRetry,
  type OutreachChannelProvider,
  type ProviderSendInput,
  type ProviderSendResult,
} from "../types";

export class InstagramOutreachProvider implements OutreachChannelProvider {
  readonly channel = "instagram" as const;

  private getConfig() {
    const token = process.env.INSTAGRAM_ACCESS_TOKEN?.trim() || "";
    const accountId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID?.trim() || "";
    return { token, accountId };
  }

  getStatus(): ChannelProviderStatus {
    const { token, accountId } = this.getConfig();
    const missingEnvVars: string[] = [];
    if (!token) missingEnvVars.push("INSTAGRAM_ACCESS_TOKEN");
    if (!accountId) missingEnvVars.push("INSTAGRAM_BUSINESS_ACCOUNT_ID");
    const configured = missingEnvVars.length === 0;

    return {
      channel: "instagram",
      providerName: configured ? "meta_instagram" : "instagram_manual",
      displayName: "Instagram (Meta API / Manual Copy)",
      configured,
      connectionStatus: configured ? "configured" : "not_configured",
      capabilities: {
        canSendAutomated: configured,
        supportsWebhooks: true,
        supportsDeliveryReceipts: false,
        supportsInboundReplies: true,
        manualCopyFallback: true,
        notes: configured
          ? "Configured via Meta Instagram Messaging API. Meta allows automated replies only within permitted messaging windows (recipient IGSID required); otherwise copy approved text manually."
          : "Configure INSTAGRAM_ACCESS_TOKEN and INSTAGRAM_BUSINESS_ACCOUNT_ID for Meta-approved replies, or use manual copy workflow.",
      },
      senderIdentity: accountId || null,
      webhookEndpoint: "/api/outreach/webhooks/instagram",
      missingEnvVars,
    };
  }

  async verifyConnection(): Promise<{ ok: boolean; detail: string }> {
    const { token, accountId } = this.getConfig();
    if (!token || !accountId) {
      return {
        ok: false,
        detail: "Missing INSTAGRAM_ACCESS_TOKEN or INSTAGRAM_BUSINESS_ACCOUNT_ID.",
      };
    }
    try {
      const res = await fetch(
        `https://graph.facebook.com/v20.0/${encodeURIComponent(accountId)}?fields=id,username`,
        {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(10_000),
          cache: "no-store",
        },
      );
      return res.ok
        ? { ok: true, detail: "Verified Meta Instagram Business Account." }
        : { ok: false, detail: `Meta Graph API returned HTTP ${res.status}.` };
    } catch (error) {
      return {
        ok: false,
        detail:
          error instanceof Error ? error.message : "Instagram check failed.",
      };
    }
  }

  async send(input: ProviderSendInput): Promise<ProviderSendResult> {
    const { token, accountId } = this.getConfig();
    if (!token || !accountId) {
      return {
        ok: false,
        provider: "instagram_manual",
        error:
          "Instagram Meta API is not configured. Copy the approved message and send manually in Instagram.",
        retryable: false,
      };
    }

    // Meta Instagram Messaging API requires an Instagram-scoped recipient ID (numeric IGSID), not a public @handle
    if (!/^\d{6,}$/.test(input.to.trim())) {
      return {
        ok: false,
        provider: "meta_instagram",
        error:
          "Meta Instagram API requires an authorized recipient IGSID (from an inbound conversation). Cold outreach to a public @handle must be copied and sent manually.",
        retryable: false,
      };
    }

    try {
      const res = await providerFetchWithRetry(
        `https://graph.facebook.com/v20.0/${encodeURIComponent(accountId)}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            recipient: { id: input.to.trim() },
            message: { text: input.body },
          }),
        },
      );
      const payload = (await res.json().catch(() => ({}))) as {
        message_id?: string;
        error?: { message?: string };
      };
      if (!res.ok || !payload.message_id) {
        return {
          ok: false,
          provider: "meta_instagram",
          error:
            payload.error?.message ??
            `Instagram API returned HTTP ${res.status}.`,
          retryable: res.status >= 500 || res.status === 429,
        };
      }
      return {
        ok: true,
        provider: "meta_instagram",
        providerMessageId: payload.message_id,
        providerStatus: "sent",
      };
    } catch (error) {
      return {
        ok: false,
        provider: "meta_instagram",
        error:
          error instanceof Error
            ? error.message
            : "Instagram API send failed.",
        retryable: true,
      };
    }
  }
}
