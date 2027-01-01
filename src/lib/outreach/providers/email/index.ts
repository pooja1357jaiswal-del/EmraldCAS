import type { ChannelProviderStatus } from "../../types";
import {
  providerFetchWithRetry,
  type OutreachChannelProvider,
  type ProviderSendInput,
  type ProviderSendResult,
} from "../types";

export class EmailOutreachProvider implements OutreachChannelProvider {
  readonly channel = "email" as const;

  private getConfig() {
    const provider = (process.env.EMAIL_PROVIDER?.trim() || "resend").toLowerCase();
    const apiKey = process.env.EMAIL_PROVIDER_API_KEY?.trim() || "";
    const fromAddress = process.env.EMAIL_FROM_ADDRESS?.trim() || "";
    const fromName = process.env.EMAIL_FROM_NAME?.trim() || "EMRALD CAS";
    return { provider, apiKey, fromAddress, fromName };
  }

  getStatus(): ChannelProviderStatus {
    const { provider, apiKey, fromAddress } = this.getConfig();
    const missingEnvVars: string[] = [];
    if (!apiKey) missingEnvVars.push("EMAIL_PROVIDER_API_KEY");
    if (!fromAddress) missingEnvVars.push("EMAIL_FROM_ADDRESS");
    const configured = missingEnvVars.length === 0;

    return {
      channel: "email",
      providerName: provider,
      displayName: provider === "sendgrid" ? "SendGrid Email" : "Resend Email",
      configured,
      connectionStatus: configured ? "configured" : "not_configured",
      capabilities: {
        canSendAutomated: configured,
        supportsWebhooks: true,
        supportsDeliveryReceipts: true,
        supportsInboundReplies: true,
        manualCopyFallback: true,
        notes: configured
          ? `Ready to send via ${provider} as ${fromAddress}.`
          : "Configure EMAIL_PROVIDER_API_KEY and EMAIL_FROM_ADDRESS to enable automated sending.",
      },
      senderIdentity: fromAddress || null,
      webhookEndpoint: "/api/outreach/webhooks/email",
      missingEnvVars,
    };
  }

  async verifyConnection(): Promise<{ ok: boolean; detail: string }> {
    const { provider, apiKey, fromAddress } = this.getConfig();
    if (!apiKey || !fromAddress) {
      return {
        ok: false,
        detail: "Missing EMAIL_PROVIDER_API_KEY or EMAIL_FROM_ADDRESS.",
      };
    }

    try {
      const endpoint =
        provider === "sendgrid"
          ? "https://api.sendgrid.com/v3/user/profile"
          : "https://api.resend.com/domains";
      const response = await fetch(endpoint, {
        method: "GET",
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      });
      if (!response.ok) {
        return {
          ok: false,
          detail: `${provider} verification failed with HTTP ${response.status}.`,
        };
      }
      return {
        ok: true,
        detail: `Verified ${provider} API credentials (${fromAddress}).`,
      };
    } catch (error) {
      return {
        ok: false,
        detail:
          error instanceof Error
            ? `Email provider check failed: ${error.message}`
            : "Email provider check failed.",
      };
    }
  }

  async send(input: ProviderSendInput): Promise<ProviderSendResult> {
    const { provider, apiKey, fromAddress, fromName } = this.getConfig();
    if (!apiKey || !fromAddress) {
      return {
        ok: false,
        provider,
        error:
          "Email provider is not configured. Set EMAIL_PROVIDER_API_KEY and EMAIL_FROM_ADDRESS.",
        retryable: false,
      };
    }

    if (!input.subject?.trim()) {
      return {
        ok: false,
        provider,
        error: "Email subject line is required before sending.",
        retryable: false,
      };
    }

    try {
      if (provider === "sendgrid") {
        const res = await providerFetchWithRetry(
          "https://api.sendgrid.com/v3/mail/send",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              personalizations: [
                {
                  to: [{ email: input.to, name: input.recipientName || undefined }],
                  custom_args: input.metadata ?? {},
                },
              ],
              from: { email: fromAddress, name: fromName },
              subject: input.subject,
              content: [{ type: "text/plain", value: input.body }],
            }),
          },
        );
        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          return {
            ok: false,
            provider: "sendgrid",
            error: `SendGrid returned HTTP ${res.status}${errText ? `: ${errText.slice(0, 160)}` : ""}`,
            retryable: res.status >= 500 || res.status === 429,
          };
        }
        const messageId =
          res.headers.get("x-message-id") ?? input.idempotencyKey;
        return {
          ok: true,
          provider: "sendgrid",
          providerMessageId: messageId,
          providerStatus: "accepted",
        };
      }

      // Default: Resend
      const res = await providerFetchWithRetry("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": input.idempotencyKey,
        },
        body: JSON.stringify({
          from: `${fromName} <${fromAddress}>`,
          to: [input.to],
          subject: input.subject,
          text: input.body,
          tags: Object.entries(input.metadata ?? {}).map(([name, value]) => ({
            name,
            value,
          })),
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
      };
      if (!res.ok || !payload.id) {
        return {
          ok: false,
          provider: "resend",
          error:
            payload.message ??
            `Resend returned HTTP ${res.status}.`,
          retryable: res.status >= 500 || res.status === 429,
        };
      }

      return {
        ok: true,
        provider: "resend",
        providerMessageId: payload.id,
        providerStatus: "sent",
      };
    } catch (error) {
      return {
        ok: false,
        provider,
        error:
          error instanceof Error ? error.message : "Email dispatch failed.",
        retryable: true,
      };
    }
  }
}
