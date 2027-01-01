import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { verifyHmacWebhook } from "../src/lib/integrations/webhook-service";
import {
  createPkcePair,
  signOAuthState,
  verifyOAuthState,
} from "../src/lib/integrations/crypto";
import { listUnifiedProviderAdapters } from "../src/lib/integrations/registry";

test("integration webhook verifies HMAC and rejects replay timestamps", () => {
  const secret = "test-webhook-secret";
  const rawBody = JSON.stringify({ eventId: "evt_1", timestamp: Date.now() / 1000 });
  const sig = createHmac("sha256", secret).update(rawBody).digest("hex");

  assert.equal(
    verifyHmacWebhook({
      rawBody,
      signatureHeader: `sha256=${sig}`,
      secret,
      timestampSeconds: Date.now() / 1000,
    }).ok,
    true,
  );

  assert.equal(
    verifyHmacWebhook({
      rawBody,
      signatureHeader: `sha256=${sig}`,
      secret,
      timestampSeconds: 1,
    }).ok,
    false,
  );
});

test("OAuth state is signed and verified", () => {
  const secret = "integration-test-encryption-key";
  const pair = createPkcePair();
  assert.ok(pair.verifier.length >= 40);
  assert.ok(pair.challenge.length >= 40);

  const token = signOAuthState(
    {
      organizationId: "11111111-1111-4111-8111-111111111111",
      businessUnitId: "22222222-2222-4222-8222-222222222222",
      providerKey: "google_calendar",
      nonce: "nonce-1",
    },
    secret,
  );

  assert.ok(verifyOAuthState(token, secret));
  const [body, sig] = token.split(".");
  const tamperedSig =
    sig === "A".repeat(sig.length)
      ? "B".repeat(sig.length)
      : "A".repeat(sig.length);
  assert.equal(
    verifyOAuthState(`${body}.${tamperedSig}`, secret),
    null,
  );
});

test("integration registry exposes provider catalog deterministically", () => {
  const adapters = listUnifiedProviderAdapters();
  assert.ok(adapters.length >= 10);

  for (const adapter of adapters) {
    assert.equal(adapter.providerKey.length > 0, true);
  }
});
