import type {
  ChannelProviderStatus,
  OutreachChannel,
  VoiceScript,
} from "../types";

export interface ProviderSendInput {
  to: string;
  recipientName?: string | null;
  subject?: string | null;
  body: string;
  voiceScript?: VoiceScript | null;
  idempotencyKey: string;
  metadata?: Record<string, string>;
}

export interface ProviderSendResult {
  ok: boolean;
  provider: string;
  providerMessageId?: string;
  providerStatus?: string;
  deliveredImmediately?: boolean;
  error?: string;
  retryable?: boolean;
}

export interface OutreachChannelProvider {
  readonly channel: OutreachChannel;
  getStatus(): ChannelProviderStatus;
  verifyConnection(): Promise<{ ok: boolean; detail: string }>;
  send(input: ProviderSendInput): Promise<ProviderSendResult>;
}

export async function providerFetchWithRetry(
  url: string,
  init: RequestInit,
  options: { timeoutMs?: number; maxRetries?: number } = {},
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 20_000;
  const maxRetries = options.maxRetries ?? 2;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
      if (
        response.ok ||
        (response.status < 500 && response.status !== 429) ||
        attempt === maxRetries
      ) {
        return response;
      }
      lastError = new Error(`Provider HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
      if (attempt === maxRetries) break;
    }
    await new Promise((resolve) =>
      setTimeout(resolve, 350 * Math.pow(2, attempt)),
    );
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Outreach provider request failed.");
}
