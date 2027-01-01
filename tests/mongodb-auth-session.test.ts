import assert from "node:assert/strict";
import test from "node:test";
import {
  createSignedSessionPayload,
  verifySignedSessionToken,
} from "../src/lib/auth/session-token";

test("MongoDB session tokens reject tampering and expiry", () => {
  process.env.AUTH_SESSION_SECRET =
    "test-session-secret-at-least-32-characters-long";

  const token = createSignedSessionPayload(
    "session-1",
    "507f1f77bcf86cd799439011",
    Date.now() + 60_000,
  );
  assert.ok(token);
  assert.ok(verifySignedSessionToken(token));
  assert.equal(
    verifySignedSessionToken(`${token.slice(0, -1)}x`),
    null,
  );

  const expired = createSignedSessionPayload(
    "session-2",
    "507f1f77bcf86cd799439011",
    Date.now() - 1,
  );
  assert.equal(verifySignedSessionToken(expired), null);
});
