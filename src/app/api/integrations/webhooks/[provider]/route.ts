import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import {
  recordCentralWebhookEvent,
  verifyHmacWebhook,
} from "@/lib/integrations/webhook-service";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const replaySchema = z.object({ eventId: z.string().uuid() });

function getSecretForProvider(provider: string): string {
  const map: Record<string, string | undefined> = {
    email: process.env.EMAIL_WEBHOOK_SECRET,
    whatsapp: process.env.WHATSAPP_WEBHOOK_SECRET,
    instagram: process.env.INSTAGRAM_WEBHOOK_SECRET,
    voice: process.env.VOICE_WEBHOOK_SECRET,
    razorpay: process.env.RAZORPAY_WEBHOOK_SECRET,
    stripe: process.env.STRIPE_WEBHOOK_SECRET,
    n8n: process.env.N8N_WEBHOOK_SECRET,
  };
  return map[provider]?.trim() || "";
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider } = await params;

  // Admin manual replay mode
  if (request.nextUrl.searchParams.get("replay") === "true") {
    let authorized;
    try {
      authorized = await requireOrganizationRole(["owner", "admin"]);
    } catch {
      return NextResponse.json({ error: "Admin or owner permission required." }, { status: 403 });
    }
    const body = await request.json().catch(() => null);
    const parsed = replaySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid eventId." }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { data: ev } = await supabase
      .from("integration_webhook_events")
      .select("id, retry_count")
      .eq("id", parsed.data.eventId)
      .eq("organization_id", authorized.membership.organization_id)
      .maybeSingle();

    if (!ev) return NextResponse.json({ error: "Webhook event not found." }, { status: 404 });

    await supabase
      .from("integration_webhook_events")
      .update({
        status: "processed",
        retry_count: (ev.retry_count ?? 0) + 1,
        error_message: null,
        processed_at: new Date().toISOString(),
      })
      .eq("id", ev.id);

    return NextResponse.json({ ok: true, replayed: true });
  }

  // Inbound signed webhook ingestion
  const secret = getSecretForProvider(provider);
  if (!secret) {
    return NextResponse.json(
      { error: `Webhook secret is not configured for provider "${provider}".` },
      { status: 503 },
    );
  }

  const rawBody = await request.text();
  const sig =
    request.headers.get("x-hub-signature-256") ??
    request.headers.get("x-razorpay-signature") ??
    request.headers.get("x-n8n-signature") ??
    request.headers.get("x-webhook-signature");

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const timestamp =
    typeof payload.timestamp === "number" ? payload.timestamp : undefined;

  const sigCheck = verifyHmacWebhook({
    rawBody,
    signatureHeader: sig,
    secret,
    timestampSeconds: timestamp,
  });

  if (!sigCheck.ok) {
    return NextResponse.json({ error: sigCheck.reason }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required for webhook persistence." },
      { status: 503 },
    );
  }

  const organizationId = String(payload.organizationId ?? "").trim();
  const providerEventId = String(payload.eventId ?? payload.id ?? "").trim();
  const eventType = String(payload.eventType ?? payload.event ?? "webhook_event");

  if (!organizationId || !providerEventId) {
    return NextResponse.json(
      { error: "Missing organizationId or eventId in verified payload." },
      { status: 400 },
    );
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const recorded = await recordCentralWebhookEvent({
    supabase: admin,
    organizationId,
    businessUnitId: payload.businessUnitId ? String(payload.businessUnitId) : null,
    providerKey: provider,
    providerEventId,
    eventType,
    normalizedPayload: payload,
    signatureVerified: true,
    replayChecked: timestamp != null,
  });

  if (!recorded.ok) {
    return NextResponse.json({ error: recorded.error }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    duplicate: recorded.duplicate,
    eventId: recorded.eventId,
  });
}
