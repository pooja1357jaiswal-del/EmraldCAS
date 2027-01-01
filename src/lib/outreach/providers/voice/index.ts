import type { ChannelProviderStatus } from "../../types";
import {
  providerFetchWithRetry,
  type OutreachChannelProvider,
  type ProviderSendInput,
  type ProviderSendResult,
} from "../types";

export class VoiceOutreachProvider implements OutreachChannelProvider {
  readonly channel = "voice" as const;

  private getConfig() {
    const provider = (
      process.env.VOICE_PROVIDER?.trim() || "voice_script_only"
    ).toLowerCase();
    const apiKey = process.env.VOICE_PROVIDER_API_KEY?.trim() || "";
    const twilioSid = process.env.VOICE_TWILIO_ACCOUNT_SID?.trim() || "";
    const fromNumber = process.env.VOICE_FROM_NUMBER?.trim() || "";
    return { provider, apiKey, twilioSid, fromNumber };
  }

  getStatus(): ChannelProviderStatus {
    const { provider, apiKey, twilioSid, fromNumber } = this.getConfig();
    const missingEnvVars: string[] = [];
    if (provider !== "voice_script_only") {
      if (!apiKey) missingEnvVars.push("VOICE_PROVIDER_API_KEY");
      if (!fromNumber) missingEnvVars.push("VOICE_FROM_NUMBER");
      if (provider === "twilio_voice" && !twilioSid) {
        missingEnvVars.push("VOICE_TWILIO_ACCOUNT_SID");
      }
    }
    const configured =
      provider !== "voice_script_only" && missingEnvVars.length === 0;

    return {
      channel: "voice",
      providerName: configured ? provider : "voice_script_only",
      displayName: configured
        ? "Authorized Voice Calling (Twilio Voice)"
        : "AI Voice Scripts (Manual Dialer Ready)",
      configured,
      connectionStatus: configured ? "configured" : "not_configured",
      capabilities: {
        canSendAutomated: configured,
        supportsWebhooks: configured,
        supportsDeliveryReceipts: configured,
        supportsInboundReplies: false,
        manualCopyFallback: true,
        notes: configured
          ? `Authorized voice dispatch configured from ${fromNumber}. Calls still require human approval and TRAI DND / compliance checks.`
          : "Generates structured calling scripts and objection prompts. Configure VOICE_PROVIDER=twilio_voice, VOICE_PROVIDER_API_KEY, VOICE_TWILIO_ACCOUNT_SID, and VOICE_FROM_NUMBER for authorized call placement.",
      },
      senderIdentity: fromNumber || null,
      webhookEndpoint: "/api/outreach/webhooks/voice",
      missingEnvVars:
        provider === "voice_script_only"
          ? [
              "VOICE_PROVIDER",
              "VOICE_PROVIDER_API_KEY",
              "VOICE_TWILIO_ACCOUNT_SID",
              "VOICE_FROM_NUMBER",
            ]
          : missingEnvVars,
    };
  }

  async verifyConnection(): Promise<{ ok: boolean; detail: string }> {
    const { provider, apiKey, twilioSid, fromNumber } = this.getConfig();
    if (provider !== "twilio_voice" || !apiKey || !twilioSid || !fromNumber) {
      return {
        ok: false,
        detail:
          "Voice provider is in script-only mode. Set VOICE_PROVIDER=twilio_voice and Twilio credentials to place calls.",
      };
    }
    try {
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
        ? { ok: true, detail: `Verified Twilio Voice account (${fromNumber}).` }
        : { ok: false, detail: `Twilio Voice check returned HTTP ${res.status}.` };
    } catch (error) {
      return {
        ok: false,
        detail:
          error instanceof Error ? error.message : "Voice check failed.",
      };
    }
  }

  async send(input: ProviderSendInput): Promise<ProviderSendResult> {
    const { provider, apiKey, twilioSid, fromNumber } = this.getConfig();
    if (provider !== "twilio_voice" || !apiKey || !twilioSid || !fromNumber) {
      return {
        ok: false,
        provider: "voice_script_only",
        error:
          "No automated voice calling provider is configured. Use the approved voice script manually and log the call outcome.",
        retryable: false,
      };
    }

    const toNumber = input.to.replace(/[^\d+]/g, "");
    if (!toNumber) {
      return {
        ok: false,
        provider: "twilio_voice",
        error: "Valid prospect phone number is required for voice call.",
        retryable: false,
      };
    }

    try {
      const auth = Buffer.from(`${twilioSid}:${apiKey}`).toString("base64");
      const safeText = input.body.replace(/[<>&"']/g, " ").slice(0, 1200);
      const twiml = `<Response><Say>${safeText}</Say></Response>`;
      const params = new URLSearchParams({
        To: toNumber.startsWith("+") ? toNumber : `+${toNumber}`,
        From: fromNumber,
        Twiml: twiml,
      });

      const res = await providerFetchWithRetry(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Calls.json`,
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
          provider: "twilio_voice",
          error: payload.message ?? `Twilio Voice returned HTTP ${res.status}.`,
          retryable: res.status >= 500 || res.status === 429,
        };
      }
      return {
        ok: true,
        provider: "twilio_voice",
        providerMessageId: payload.sid,
        providerStatus: payload.status ?? "queued",
      };
    } catch (error) {
      return {
        ok: false,
        provider: "twilio_voice",
        error:
          error instanceof Error ? error.message : "Voice call placement failed.",
        retryable: true,
      };
    }
  }
}
