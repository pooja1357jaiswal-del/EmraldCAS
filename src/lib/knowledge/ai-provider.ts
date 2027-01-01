import {
  structuredAssistantOutputSchema,
  type StructuredAssistantOutput,
} from "./schemas";

export interface KnowledgeAIConfigStatus {
  chatConfigured: boolean;
  chatBaseUrlHost: string | null;
  chatModel: string | null;
  embeddingConfigured: boolean;
  embeddingBaseUrlHost: string | null;
  embeddingModel: string | null;
  embeddingDimensions: number;
  malwareScannerConfigured: boolean;
}

export interface ChatCompletionUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
}

export interface EmbeddingBatchResult {
  embeddings: number[][];
  dimensions: number;
  provider: string;
  model: string;
  totalTokens: number;
  estimatedCostUsd: number;
}

const DEFAULT_EMBEDDING_DIMENSIONS = 1536;

function safeHost(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

export function getKnowledgeAIConfigStatus(
  overrideDimensions?: number,
): KnowledgeAIConfigStatus {
  const chatKey = process.env.AI_PROVIDER_API_KEY?.trim();
  const chatBaseUrl = process.env.AI_PROVIDER_BASE_URL?.trim();
  const chatModel = process.env.AI_PROVIDER_MODEL?.trim();

  const embKey = (
    process.env.AI_EMBEDDING_API_KEY || process.env.AI_PROVIDER_API_KEY
  )?.trim();
  const embBaseUrl = (
    process.env.AI_EMBEDDING_BASE_URL || process.env.AI_PROVIDER_BASE_URL
  )?.trim();
  const embModel = process.env.AI_EMBEDDING_MODEL?.trim();

  const envDims = Number(process.env.AI_EMBEDDING_DIMENSIONS ?? "");
  const embeddingDimensions =
    overrideDimensions ??
    (Number.isFinite(envDims) && envDims >= 64 && envDims <= 3072
      ? envDims
      : DEFAULT_EMBEDDING_DIMENSIONS);

  return {
    chatConfigured: Boolean(chatKey && chatBaseUrl && chatModel),
    chatBaseUrlHost: safeHost(chatBaseUrl),
    chatModel: chatModel || null,
    embeddingConfigured: Boolean(embKey && embBaseUrl && embModel),
    embeddingBaseUrlHost: safeHost(embBaseUrl),
    embeddingModel: embModel || null,
    embeddingDimensions,
    malwareScannerConfigured: Boolean(
      process.env.MALWARE_SCAN_WEBHOOK_URL?.trim(),
    ),
  };
}

export function estimateChatCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const lower = model.toLowerCase();
  // Conservative indicative rates ($ per 1M tokens) when provider doesn't return exact billing
  let inputPerMillion = 0.5;
  let outputPerMillion = 1.5;
  if (lower.includes("gpt-4o-mini") || lower.includes("flash") || lower.includes("haiku")) {
    inputPerMillion = 0.15;
    outputPerMillion = 0.6;
  } else if (lower.includes("gpt-4o") || lower.includes("sonnet") || lower.includes("pro")) {
    inputPerMillion = 2.5;
    outputPerMillion = 10.0;
  }
  const cost =
    (inputTokens / 1_000_000) * inputPerMillion +
    (outputTokens / 1_000_000) * outputPerMillion;
  return Number(cost.toFixed(6));
}

export function estimateEmbeddingCostUsd(
  model: string,
  totalTokens: number,
): number {
  const lower = model.toLowerCase();
  const perMillion = lower.includes("large") ? 0.13 : 0.02;
  return Number(((totalTokens / 1_000_000) * perMillion).toFixed(6));
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  options: { timeoutMs?: number; maxRetries?: number } = {},
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 45_000;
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
      lastError = new Error(`Provider returned HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
      if (attempt === maxRetries) break;
    }
    const backoffMs = 400 * Math.pow(2, attempt);
    await new Promise((resolve) => setTimeout(resolve, backoffMs));
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("AI provider request failed.");
}

export function validateVectorDimensions(
  vector: unknown,
  expectedDimensions: number,
): number[] {
  if (!Array.isArray(vector)) {
    throw new Error("Embedding vector is not an array.");
  }
  if (vector.length !== expectedDimensions) {
    throw new Error(
      `Embedding dimension mismatch: expected ${expectedDimensions}, received ${vector.length}.`,
    );
  }
  for (let i = 0; i < vector.length; i += 1) {
    if (typeof vector[i] !== "number" || !Number.isFinite(vector[i])) {
      throw new Error(`Invalid numeric component at embedding index ${i}.`);
    }
  }
  return vector as number[];
}

export async function generateEmbeddings(
  texts: string[],
  options: { expectedDimensions?: number; modelOverride?: string } = {},
): Promise<EmbeddingBatchResult> {
  const apiKey = (
    process.env.AI_EMBEDDING_API_KEY || process.env.AI_PROVIDER_API_KEY
  )?.trim();
  const baseUrl = (
    process.env.AI_EMBEDDING_BASE_URL || process.env.AI_PROVIDER_BASE_URL
  )?.trim();
  const model = (
    options.modelOverride || process.env.AI_EMBEDDING_MODEL
  )?.trim();

  if (!apiKey || !baseUrl || !model) {
    throw new Error(
      "Embedding provider is not configured. Set AI_EMBEDDING_MODEL and AI_EMBEDDING_API_KEY/AI_EMBEDDING_BASE_URL (or AI_PROVIDER_*).",
    );
  }

  const expectedDimensions =
    options.expectedDimensions ?? getKnowledgeAIConfigStatus().embeddingDimensions;

  const batchSize = 20;
  const allEmbeddings: number[][] = [];
  let totalTokens = 0;

  for (let offset = 0; offset < texts.length; offset += batchSize) {
    const batch = texts.slice(offset, offset + batchSize);
    const bodyPayload: Record<string, unknown> = {
      model,
      input: batch,
    };
    if (model.includes("text-embedding-3")) {
      bodyPayload.dimensions = expectedDimensions;
    }

    const response = await fetchWithRetry(
      `${baseUrl.replace(/\/$/, "")}/embeddings`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(bodyPayload),
      },
      { timeoutMs: 45_000, maxRetries: 2 },
    );

    if (!response.ok) {
      const textErr = await response.text().catch(() => "");
      throw new Error(
        `Embedding provider returned HTTP ${response.status}${textErr ? `: ${textErr.slice(0, 180)}` : ""}`,
      );
    }

    const payload = (await response.json()) as {
      data?: Array<{ index?: number; embedding?: unknown }>;
      usage?: { total_tokens?: number; prompt_tokens?: number };
    };

    const items = [...(payload.data ?? [])].sort(
      (a, b) => (a.index ?? 0) - (b.index ?? 0),
    );
    if (items.length !== batch.length) {
      throw new Error(
        `Embedding count mismatch: sent ${batch.length} chunks, received ${items.length} vectors.`,
      );
    }

    for (const item of items) {
      allEmbeddings.push(
        validateVectorDimensions(item.embedding, expectedDimensions),
      );
    }

    totalTokens +=
      payload.usage?.total_tokens ?? payload.usage?.prompt_tokens ?? 0;
  }

  return {
    embeddings: allEmbeddings,
    dimensions: expectedDimensions,
    provider: "openai-compatible",
    model,
    totalTokens,
    estimatedCostUsd: estimateEmbeddingCostUsd(model, totalTokens),
  };
}

export async function generateStructuredSalesAnswer(params: {
  systemPrompt: string;
  userContextPayload: Record<string, unknown>;
}): Promise<{
  data: StructuredAssistantOutput;
  provider: string;
  model: string;
  usage: ChatCompletionUsage;
}> {
  const apiKey = process.env.AI_PROVIDER_API_KEY?.trim();
  const baseUrl = process.env.AI_PROVIDER_BASE_URL?.trim();
  const model = process.env.AI_PROVIDER_MODEL?.trim();

  if (!apiKey || !baseUrl || !model) {
    throw new Error(
      "AI provider is not configured. Set AI_PROVIDER_API_KEY, AI_PROVIDER_BASE_URL, and AI_PROVIDER_MODEL server-side.",
    );
  }

  const response = await fetchWithRetry(
    `${baseUrl.replace(/\/$/, "")}/chat/completions`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: params.systemPrompt },
          { role: "user", content: JSON.stringify(params.userContextPayload) },
        ],
      }),
    },
    { timeoutMs: 60_000, maxRetries: 2 },
  );

  if (!response.ok) {
    const errBody = await response.text().catch(() => "");
    throw new Error(
      `AI provider returned HTTP ${response.status}${errBody ? `: ${errBody.slice(0, 180)}` : ""}`,
    );
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: unknown } }>;
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
    };
  };

  const rawContent = payload.choices?.[0]?.message?.content;
  if (typeof rawContent !== "string" || !rawContent.trim()) {
    throw new Error("AI provider returned an empty response.");
  }

  let jsonParsed: unknown;
  try {
    jsonParsed = JSON.parse(rawContent);
  } catch {
    throw new Error("AI provider returned invalid JSON.");
  }

  const validated = structuredAssistantOutputSchema.safeParse(jsonParsed);

  if (!validated.success) {
    throw new Error(
      `AI provider response failed schema validation: ${validated.error.issues[0]?.message ?? "invalid shape"}`,
    );
  }

  const inputTokens = payload.usage?.prompt_tokens ?? 0;
  const outputTokens = payload.usage?.completion_tokens ?? 0;
  const totalTokens = payload.usage?.total_tokens ?? inputTokens + outputTokens;

  return {
    data: validated.data,
    provider: "openai-compatible",
    model,
    usage: {
      inputTokens,
      outputTokens,
      totalTokens,
      estimatedCostUsd: estimateChatCostUsd(model, inputTokens, outputTokens),
    },
  };
}
