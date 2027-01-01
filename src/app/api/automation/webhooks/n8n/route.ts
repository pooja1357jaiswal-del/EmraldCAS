import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyN8nWebhookSignature } from "@/lib/n8n/client";

export async function POST(request: NextRequest) {
  const secret = process.env.N8N_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { error: "N8N_WEBHOOK_SECRET is not configured." },
      { status: 503 },
    );
  }

  const rawBody = await request.text();
  const sig = request.headers.get("x-n8n-signature");
  if (!verifyN8nWebhookSignature({ rawBody, signatureHeader: sig, secret })) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY required for webhook logging." },
      { status: 503 },
    );
  }

  const organizationId = String(payload.organizationId ?? "").trim();
  const eventId = String(payload.eventId ?? payload.executionId ?? "").trim();
  if (!organizationId || !eventId) {
    return NextResponse.json({ ok: true, skipped: "Missing organizationId or eventId." });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  await admin.from("automation_audit_logs").insert({
    organization_id: organizationId,
    action: "n8n_webhook_received",
    target_type: "n8n_webhook",
    target_id: eventId,
    metadata: payload,
  });

  return NextResponse.json({ ok: true, verified: true, eventId });
}
