import { createHmac, timingSafeEqual } from "node:crypto";

export interface N8nConfigStatus {
  configured: boolean;
  baseUrlConfigured: boolean;
  apiKeyConfigured: boolean;
  webhookSecretConfigured: boolean;
  baseUrlDisplay: string | null;
  missingEnvVars: string[];
}

export function getN8nConfigStatus(overrideBaseUrl?: string | null): N8nConfigStatus {
  const envBase = process.env.N8N_BASE_URL?.trim() || "";
  const effectiveBase = envBase || (overrideBaseUrl?.trim() ?? "");
  const apiKey = process.env.N8N_API_KEY?.trim() || "";
  const webhookSecret = process.env.N8N_WEBHOOK_SECRET?.trim() || "";

  const missing: string[] = [];
  if (!effectiveBase) missing.push("N8N_BASE_URL");
  if (!apiKey) missing.push("N8N_API_KEY");
  if (!webhookSecret) missing.push("N8N_WEBHOOK_SECRET");

  return {
    configured: Boolean(effectiveBase && apiKey),
    baseUrlConfigured: Boolean(effectiveBase),
    apiKeyConfigured: Boolean(apiKey),
    webhookSecretConfigured: Boolean(webhookSecret),
    baseUrlDisplay: effectiveBase || null,
    missingEnvVars: missing,
  };
}

export async function checkN8nHealth(overrideBaseUrl?: string | null): Promise<{
  status: "not_configured" | "connected" | "unreachable" | "error";
  httpStatus?: number;
  error?: string;
}> {
  const cfg = getN8nConfigStatus(overrideBaseUrl);
  if (!cfg.configured || !cfg.baseUrlDisplay) {
    return {
      status: "not_configured",
      error: `n8n is not configured (${cfg.missingEnvVars.join(", ")}).`,
    };
  }

  const apiKey = process.env.N8N_API_KEY!.trim();
  const base = cfg.baseUrlDisplay.replace(/\/$/, "");

  try {
    const res = await fetch(`${base}/api/v1/workflows?limit=1`, {
      method: "GET",
      headers: {
        "X-N8N-API-KEY": apiKey,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });

    if (res.ok) {
      return { status: "connected", httpStatus: res.status };
    }
    return {
      status: "error",
      httpStatus: res.status,
      error: `n8n returned HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      status: "unreachable",
      error: err instanceof Error ? err.message : "Could not reach n8n server.",
    };
  }
}

export async function executeN8nWorkflowWithRetry(params: {
  baseUrl?: string | null;
  n8nWorkflowId: string;
  payload: Record<string, unknown>;
  idempotencyKey: string;
  maxAttempts?: number;
  backoffMs?: number;
}): Promise<
  | { ok: true; attempts: number; data: Record<string, unknown> }
  | { ok: false; attempts: number; statusCode: number; error: string }
> {
  const cfg = getN8nConfigStatus(params.baseUrl);
  if (!cfg.configured || !cfg.baseUrlDisplay) {
    return {
      ok: false,
      attempts: 0,
      statusCode: 503,
      error: `n8n is not configured (${cfg.missingEnvVars.join(", ")}).`,
    };
  }

  const apiKey = process.env.N8N_API_KEY!.trim();
  const base = cfg.baseUrlDisplay.replace(/\/$/, "");
  const maxAttempts = Math.max(1, Math.min(4, params.maxAttempts ?? 3));
  const baseBackoff = Math.max(50, Math.min(5000, params.backoffMs ?? 500));

  let lastError = "Execution failed";
  let lastStatus = 502;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await fetch(
        `${base}/api/v1/workflows/${encodeURIComponent(params.n8nWorkflowId)}/run`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-N8N-API-KEY": apiKey,
            "Idempotency-Key": params.idempotencyKey,
          },
          body: JSON.stringify(params.payload),
          signal: AbortSignal.timeout(15_000),
          cache: "no-store",
        },
      );

      if (res.ok) {
        const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        return { ok: true, attempts: attempt, data: json };
      }

      lastStatus = res.status;
      lastError = `n8n returned HTTP ${res.status}`;
      if (res.status < 500 && res.status !== 429) {
        return { ok: false, attempts: attempt, statusCode: lastStatus, error: lastError };
      }
    } catch (err) {
      lastStatus = 502;
      lastError = err instanceof Error ? err.message : "Network error calling n8n";
    }

    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, baseBackoff * 2 ** (attempt - 1)));
    }
  }

  return { ok: false, attempts: maxAttempts, statusCode: lastStatus, error: lastError };
}

export function verifyN8nWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null;
  secret: string;
}): boolean {
  if (!params.signatureHeader || !params.secret) return false;
  const expected = createHmac("sha256", params.secret)
    .update(params.rawBody)
    .digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(params.signatureHeader.trim(), "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
