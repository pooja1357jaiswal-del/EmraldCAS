import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  recordProviderWebhookEvent,
  verifyWebhookSignature,
} from "@/lib/outreach/outreach-service";
import { getPublicSupabaseEnvironment } from "@/lib/supabase/env";

const webhookEventSchema = z.object({
  provider: z.string().min(2),
  providerEventId: z.string().min(2),
  providerMessageId: z.string().min(2),
  eventType: z.enum(["delivered", "bounced", "failed", "replied", "opted_out"]),
  occurredAt: z.string().optional(),
  timestamp: z.number().optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
});

function getWebhookSecretForChannel(channel: string): string | undefined {
  if (channel === "email") return process.env.EMAIL_WEBHOOK_SECRET?.trim();
  if (channel === "whatsapp") return process.env.WHATSAPP_WEBHOOK_SECRET?.trim();
  if (channel === "instagram") return process.env.INSTAGRAM_WEBHOOK_SECRET?.trim();
  if (channel === "voice") return process.env.VOICE_WEBHOOK_SECRET?.trim();
  return undefined;
}

export async function GET(
  request: NextRequest,
  contextRoute: { params: Promise<{ channel: string }> },
) {
  const { channel } = await contextRoute.params;
  if (channel === "whatsapp" || channel === "instagram") {
    const mode = request.nextUrl.searchParams.get("hub.mode");
    const token = request.nextUrl.searchParams.get("hub.verify_token");
    const challenge = request.nextUrl.searchParams.get("hub.challenge");
    const expected = process.env.WHATSAPP_VERIFY_TOKEN?.trim();

    if (mode === "subscribe" && expected && token === expected && challenge) {
      return new NextResponse(challenge, { status: 200 });
    }
    return NextResponse.json({ error: "Verification failed." }, { status: 403 });
  }
  return NextResponse.json({ ok: true, channel });
}

export async function POST(
  request: NextRequest,
  contextRoute: { params: Promise<{ channel: string }> },
) {
  const { channel } = await contextRoute.params;
  const secret = getWebhookSecretForChannel(channel);
  if (!secret) {
    return NextResponse.json(
      { error: `Webhook secret is not configured for ${channel}.` },
      { status: 503 },
    );
  }

  const rawBody = await request.text();
  const sigHeader =
    request.headers.get("x-outreach-signature") ??
    request.headers.get("x-hub-signature-256");

  if (!verifyWebhookSignature({ rawBody, signatureHeader: sigHeader, secret })) {
    return NextResponse.json(
      { error: "Invalid webhook signature." },
      { status: 401 },
    );
  }

  const json = await Promise.resolve(rawBody)
    .then((b) => JSON.parse(b))
    .catch(() => null);
  const parsed = webhookEventSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid webhook event payload." },
      { status: 400 },
    );
  }

  // Replay protection: reject timestamps older than 5 minutes when timestamp provided
  if (parsed.data.timestamp) {
    const ageSeconds = Math.abs(Date.now() / 1000 - parsed.data.timestamp);
    if (ageSeconds > 300) {
      return NextResponse.json(
        { error: "Webhook timestamp outside replay window." },
        { status: 401 },
      );
    }
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceRoleKey) {
    return NextResponse.json(
      {
        error:
          "SUPABASE_SERVICE_ROLE_KEY is required for authenticated server-side webhook persistence.",
      },
      { status: 503 },
    );
  }

  const publicEnv = getPublicSupabaseEnvironment();
  const adminClient = createClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    serviceRoleKey,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const result = await recordProviderWebhookEvent({
    supabase: adminClient,
    provider: parsed.data.provider,
    providerEventId: parsed.data.providerEventId,
    providerMessageId: parsed.data.providerMessageId,
    eventType: parsed.data.eventType,
    occurredAt: parsed.data.occurredAt,
    payload: parsed.data.payload ?? {},
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 404 });
  }

  return NextResponse.json({ ok: true, duplicate: result.duplicate });
}
