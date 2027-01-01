import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createPkcePair,
  decryptCredentialPayload,
  encryptCredentialPayload,
  signOAuthState,
  verifyOAuthState,
} from "../src/lib/integrations/crypto";
import { listUnifiedProviderAdapters } from "../src/lib/integrations/registry";
import {
  recordCentralWebhookEvent,
  verifyHmacWebhook,
} from "../src/lib/integrations/webhook-service";

test("AES-256-GCM credential encryption round-trip and OAuth PKCE/state verification", () => {
  const key = "0123456789abcdef0123456789abcdef";
  const secretPayload = { accessToken: "tok_secret_123", refreshToken: "ref_456" };
  const encrypted = encryptCredentialPayload(secretPayload, key);
  assert.ok(!encrypted.includes("tok_secret_123"));
  const decrypted = decryptCredentialPayload(encrypted, key);
  assert.deepEqual(decrypted, secretPayload);

  const pkce = createPkcePair();
  assert.ok(pkce.verifier.length > 20 && pkce.challenge.length > 20);
  assert.notEqual(pkce.verifier, pkce.challenge);

  const signed = signOAuthState(
    { organizationId: "org-1", businessUnitId: "bp-1", providerKey: "google_calendar", nonce: "n-1" },
    key,
  );
  const verified = verifyOAuthState(signed, key);
  assert.equal(verified?.organizationId, "org-1");
  assert.equal(verifyOAuthState(signed + "tamper", key), null);
});

test("unified provider registry covers all omnichannel, calendar, payment, n8n, and CRM adapters honestly", () => {
  const adapters = listUnifiedProviderAdapters();
  const keys = new Set(adapters.map((a) => a.providerKey));
  for (const expected of [
    "email",
    "whatsapp",
    "instagram",
    "linkedin",
    "voice",
    "google_calendar",
    "outlook_calendar",
    "razorpay",
    "stripe",
    "n8n",
    "crm_csv_xlsx",
  ]) {
    assert.ok(keys.has(expected), `Missing adapter: ${expected}`);
  }
});

test("central webhook service enforces HMAC signature, replay window, and duplicate event prevention", async () => {
  const secret = "whsec_step23_test";
  const nowSec = Math.floor(Date.now() / 1000);
  const rawBody = JSON.stringify({ organizationId: "org-1", eventId: "evt-1", timestamp: nowSec });
  const sig = createHmac("sha256", secret).update(rawBody).digest("hex");

  assert.equal(
    verifyHmacWebhook({ rawBody, signatureHeader: `sha256=${sig}`, secret, timestampSeconds: nowSec }).ok,
    true,
  );
  assert.equal(
    verifyHmacWebhook({ rawBody, signatureHeader: sig, secret, timestampSeconds: nowSec - 600 }).ok,
    false,
  );
  assert.equal(
    verifyHmacWebhook({ rawBody: rawBody + "x", signatureHeader: sig, secret }).ok,
    false,
  );

  // Duplicate event detection
  let seen = false;
  const mockSupabase = {
    from() {
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        async maybeSingle() {
          return { data: seen ? { id: "row-1" } : null };
        },
        insert() {
          seen = true;
          return {
            select() {
              return {
                async single() {
                  return { data: { id: "row-1" }, error: null };
                },
              };
            },
          };
        },
      };
    },
  } as unknown as SupabaseClient;

  const first = await recordCentralWebhookEvent({
    supabase: mockSupabase,
    organizationId: "org-1",
    providerKey: "whatsapp",
    providerEventId: "evt-1",
    eventType: "delivered",
    normalizedPayload: {},
    signatureVerified: true,
    replayChecked: true,
  });
  assert.equal(first.ok && !first.duplicate, true);

  const dup = await recordCentralWebhookEvent({
    supabase: mockSupabase,
    organizationId: "org-1",
    providerKey: "whatsapp",
    providerEventId: "evt-1",
    eventType: "delivered",
    normalizedPayload: {},
    signatureVerified: true,
    replayChecked: true,
  });
  assert.equal(dup.ok && dup.duplicate, true);
});

test("Step 23 migration enables RLS on connections, webhook events, and health logs", () => {
  const sql = fs.readFileSync(
    path.join(
      process.cwd(),
      "supabase",
      "migrations",
      "20261226002300_integrations_omnichannel_hub.sql",
    ),
    "utf8",
  );
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.integration_connections/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.integration_webhook_events/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.integration_health_logs/i);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
});
