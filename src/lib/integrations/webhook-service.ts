import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export function verifyHmacWebhook(params: {
  rawBody: string;
  signatureHeader: string | null;
  secret: string;
  timestampSeconds?: number;
  maxAgeSeconds?: number;
}): { ok: true } | { ok: false; reason: string } {
  if (!params.secret) {
    return { ok: false, reason: "Webhook secret not configured." };
  }
  if (!params.signatureHeader) {
    return { ok: false, reason: "Missing webhook signature header." };
  }

  if (params.timestampSeconds != null) {
    const age = Math.abs(Date.now() / 1000 - params.timestampSeconds);
    if (age > (params.maxAgeSeconds ?? 300)) {
      return { ok: false, reason: "Webhook timestamp outside replay window." };
    }
  }

  const cleanSig = params.signatureHeader.replace(/^sha256=/i, "").trim();
  const expected = createHmac("sha256", params.secret)
    .update(params.rawBody)
    .digest("hex");

  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(cleanSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: "Invalid HMAC signature." };
  }
  return { ok: true };
}

export async function recordCentralWebhookEvent(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId?: string | null;
  providerKey: string;
  providerEventId: string;
  eventType: string;
  normalizedPayload: Record<string, unknown>;
  signatureVerified: boolean;
  replayChecked: boolean;
}): Promise<{ ok: true; duplicate: boolean; eventId?: string } | { ok: false; error: string }> {
  const { data: existing } = await params.supabase
    .from("integration_webhook_events")
    .select("id")
    .eq("provider_key", params.providerKey)
    .eq("provider_event_id", params.providerEventId)
    .maybeSingle();

  if (existing) {
    return { ok: true, duplicate: true, eventId: existing.id };
  }

  const { data, error } = await params.supabase
    .from("integration_webhook_events")
    .insert({
      organization_id: params.organizationId,
      business_unit_id: params.businessUnitId ?? null,
      provider_key: params.providerKey,
      provider_event_id: params.providerEventId,
      event_type: params.eventType,
      signature_verified: params.signatureVerified,
      replay_checked: params.replayChecked,
      status: "processed",
      normalized_payload: params.normalizedPayload,
      processed_at: new Date().toISOString(),
    })
    .select("id")
    .single();

  if (error) return { ok: false, error: error.message };
  return { ok: true, duplicate: false, eventId: data?.id };
}
