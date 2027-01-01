import type { ChannelProviderStatus } from "../../types";
import {
  providerFetchWithRetry,
  type OutreachChannelProvider,
  type ProviderSendInput,
  type ProviderSendResult,
} from "../types";

export class WhatsAppOutreachProvider implements OutreachChannelProvider {
  readonly channel = "whatsapp" as const;

  private getConfig() {
    const provider = (
      process.env.WHATSAPP_PROVIDER?.trim() || "whatsapp_cloud"
    ).toLowerCase();
    const apiKey = process.env.WHATSAPP_PROVIDER_API_KEY?.trim() || "";
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || "";
    const twilioSid = process.env.WHATSAPP_TWILIO_ACCOUNT_SID?.trim() || "";
    const twilioFrom = process.env.WHATSAPP_TWILIO_FROM?.trim() || "";
    return { provider, apiKey, phoneNumberId, twilioSid, twilioFrom };
  }

  getStatus(): ChannelProviderStatus {
    const { provider, apiKey, phoneNumberId, twilioSid, twilioFrom } =
      this.getConfig();
    const missingEnvVars: string[] = [];
    if (!apiKey) missingEnvVars.push("WHATSAPP_PROVIDER_API_KEY");
    if (provider === "twilio") {
      if (!twilioSid) missingEnvVars.push("WHATSAPP_TWILIO_ACCOUNT_SID");
      if (!twilioFrom) missingEnvVars.push("WHATSAPP_TWILIO_FROM");
    } else if (!phoneNumberId) {
      missingEnvVars.push("WHATSAPP_PHONE_NUMBER_ID");
    }

    const configured = missingEnvVars.length === 0;
    return {
      channel: "whatsapp",
      providerName: provider,
      displayName:
        provider === "twilio"
          ? "Twilio WhatsApp"
          : "Meta WhatsApp Business Platform",
      configured,
      connectionStatus: configured ? "configured" : "not_configured",
      capabilities: {
        canSendAutomated: configured,
        supportsWebhooks: true,
        supportsDeliveryReceipts: true,
        supportsInboundReplies: true,
        manualCopyFallback: true,
        notes: configured
          ? `Configured via ${provider}. Business-initiated WhatsApp messages must comply with approved Meta template & opt-in rules.`
          : "Configure official WhatsApp Business Cloud or Twilio credentials server-side.",
      },
      senderIdentity: (provider === "twilio" ? twilioFrom : phoneNumberId) || null,
      webhookEndpoint: "/api/outreach/webhooks/whatsapp",
      missingEnvVars,
    };
  }

  async verifyConnection(): Promise<{ ok: boolean; detail: string }> {
    const { provider, apiKey, phoneNumberId, twilioSid } = this.getConfig();
    if (!apiKey) {
      return { ok: false, detail: "Missing WHATSAPP_PROVIDER_API_KEY." };
    }

    try {
      if (provider === "twilio") {
        if (!twilioSid) {
          return { ok: false, detail: "Missing WHATSAPP_TWILIO_ACCOUNT_SID." };
        }
        const auth = Buffer.from(`${twilioSid}:${apiKey}`).toString("base64");
        const res = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}.json`,
          {
            headers: { Authorization: `Basic ${auth}` },
            signal: AbortSignal.timeout(10_000),
            cache: "no-store",
          },
        );
        return res.ok
          ? { ok: true, detail: "Verified Twilio WhatsApp account." }
          : { ok: false, detail: `Twilio check returned HTTP ${res.status}.` };
      }

      if (!phoneNumberId) {
        return { ok: false, detail: "Missing WHATSAPP_PHONE_NUMBER_ID." };
      }
      const res = await fetch(
        `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name`,
        {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: AbortSignal.timeout(10_000),
          cache: "no-store",
        },
      );
      return res.ok
        ? { ok: true, detail: "Verified Meta WhatsApp Business phone number." }
        : { ok: false, detail: `Meta Graph API returned HTTP ${res.status}.` };
    } catch (error) {
      return {
        ok: false,
        detail:
          error instanceof Error
            ? `WhatsApp check failed: ${error.message}`
            : "WhatsApp check failed.",
      };
    }
  }

  async send(input: ProviderSendInput): Promise<ProviderSendResult> {
    const { provider, apiKey, phoneNumberId, twilioSid, twilioFrom } =
      this.getConfig();

    const normalizedTo = input.to.replace(/[^\d+]/g, "");
    if (!normalizedTo) {
      return {
        ok: false,
        provider,
        error: "Valid recipient WhatsApp phone number is required.",
        retryable: false,
      };
    }

    if (provider === "twilio") {
      if (!apiKey || !twilioSid || !twilioFrom) {
        return {
          ok: false,
          provider: "twilio",
          error:
            "Twilio WhatsApp is not configured. Set WHATSAPP_PROVIDER_API_KEY, WHATSAPP_TWILIO_ACCOUNT_SID, and WHATSAPP_TWILIO_FROM.",
          retryable: false,
        };
      }
      try {
        const auth = Buffer.from(`${twilioSid}:${apiKey}`).toString("base64");
        const params = new URLSearchParams({
          To: `whatsapp:${normalizedTo.startsWith("+") ? normalizedTo : `+${normalizedTo}`}`,
          From: twilioFrom.startsWith("whatsapp:")
            ? twilioFrom
            : `whatsapp:${twilioFrom}`,
          Body: input.body,
        });
        const res = await providerFetchWithRetry(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
          {
            method: "POST",
            headers: {
              Authorization: `Basic ${auth}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: params.toString(),
          },
        );
        const payload = (await res.json().catch(() => ({}))) as {
          sid?: string;
          status?: string;
          message?: string;
        };
        if (!res.ok || !payload.sid) {
          return {
            ok: false,
            provider: "twilio",
            error: payload.message ?? `Twilio returned HTTP ${res.status}.`,
            retryable: res.status >= 500 || res.status === 429,
          };
        }
        return {
          ok: true,
          provider: "twilio",
          providerMessageId: payload.sid,
          providerStatus: payload.status ?? "queued",
        };
      } catch (error) {
        return {
          ok: false,
          provider: "twilio",
          error:
            error instanceof Error
              ? error.message
              : "Twilio WhatsApp send failed.",
          retryable: true,
        };
      }
    }

    // Meta WhatsApp Cloud API
    if (!apiKey || !phoneNumberId) {
      return {
        ok: false,
        provider: "whatsapp_cloud",
        error:
          "WhatsApp Business Cloud API is not configured. Set WHATSAPP_PROVIDER_API_KEY and WHATSAPP_PHONE_NUMBER_ID.",
        retryable: false,
      };
    }

    try {
      const res = await providerFetchWithRetry(
        `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId)}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: normalizedTo.replace(/^\+/, ""),
            type: "text",
            text: { preview_url: false, body: input.body },
          }),
        },
      );
      const payload = (await res.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string };
      };
      const messageId = payload.messages?.[0]?.id;
      if (!res.ok || !messageId) {
        return {
          ok: false,
          provider: "whatsapp_cloud",
          error:
            payload.error?.message ??
            `WhatsApp Cloud API returned HTTP ${res.status}.`,
          retryable: res.status >= 500 || res.status === 429,
        };
      }
      return {
        ok: true,
        provider: "whatsapp_cloud",
        providerMessageId: messageId,
        providerStatus: "accepted",
      };
    } catch (error) {
      return {
        ok: false,
        provider: "whatsapp_cloud",
        error:
          error instanceof Error
            ? error.message
            : "WhatsApp Cloud API request failed.",
        retryable: true,
      };
    }
  }
}
