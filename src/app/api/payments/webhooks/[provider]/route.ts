import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  verifyRazorpayWebhookSignature,
  verifyStripeWebhookSignature,
} from "@/lib/finance/gateways";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider } = await params;
  const rawBody = await request.text();

  if (provider === "razorpay") {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
    if (!secret) {
      return NextResponse.json(
        { error: "RAZORPAY_WEBHOOK_SECRET is not configured." },
        { status: 503 },
      );
    }
    const sig = request.headers.get("x-razorpay-signature");
    if (!verifyRazorpayWebhookSignature({ rawBody, signatureHeader: sig, secret })) {
      return NextResponse.json({ error: "Invalid Razorpay signature." }, { status: 401 });
    }
  } else if (provider === "stripe") {
    const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!secret) {
      return NextResponse.json(
        { error: "STRIPE_WEBHOOK_SECRET is not configured." },
        { status: 503 },
      );
    }
    const sig = request.headers.get("stripe-signature");
    if (!verifyStripeWebhookSignature({ rawBody, signatureHeader: sig, secret })) {
      return NextResponse.json({ error: "Invalid Stripe signature." }, { status: 401 });
    }
  } else {
    return NextResponse.json({ error: "Unsupported payment provider." }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY required for webhook ingestion." },
      { status: 503 },
    );
  }

  let parsedPayload: Record<string, unknown>;
  try {
    parsedPayload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const providerEventId = String(parsedPayload.id ?? parsedPayload.event_id ?? "");
  const eventType = String(parsedPayload.event ?? parsedPayload.type ?? "unknown");

  if (!providerEventId) {
    return NextResponse.json({ ok: true, skipped: "No event ID provided." });
  }

  const { data: existing } = await admin
    .from("payment_events")
    .select("id")
    .eq("provider", provider)
    .eq("provider_event_id", providerEventId)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({ ok: true, duplicate: true });
  }

  return NextResponse.json({
    ok: true,
    verified: true,
    provider,
    eventType,
    note: "Signature verified; map provider metadata.organization_id to persist invoice reconciliation.",
  });
}
