import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

function deriveAesKey(rawSecret: string): Buffer {
  return createHash("sha256").update(rawSecret).digest();
}

export function encryptCredentialPayload(
  payload: Record<string, unknown>,
  secretOverride?: string,
): string {
  const secret = (secretOverride ?? process.env.INTEGRATION_ENCRYPTION_KEY)?.trim();
  if (!secret || secret.length < 16) {
    throw new Error(
      "INTEGRATION_ENCRYPTION_KEY (16+ chars) is required on the server to encrypt credentials.",
    );
  }
  const key = deriveAesKey(secret);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(".");
}

export function decryptCredentialPayload(
  blob: string,
  secretOverride?: string,
): Record<string, unknown> {
  const secret = (secretOverride ?? process.env.INTEGRATION_ENCRYPTION_KEY)?.trim();
  if (!secret || secret.length < 16) {
    throw new Error("INTEGRATION_ENCRYPTION_KEY is not configured.");
  }
  const [ivB64, tagB64, dataB64] = blob.split(".");
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error("Malformed encrypted credential blob.");
  }
  const key = deriveAesKey(secret);
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivB64, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64url")),
    decipher.final(),
  ]).toString("utf8");
  return JSON.parse(plain) as Record<string, unknown>;
}

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function signOAuthState(
  statePayload: { organizationId: string; businessUnitId?: string | null; providerKey: string; nonce: string },
  secretOverride?: string,
): string {
  const secret =
    (secretOverride ?? process.env.INTEGRATION_ENCRYPTION_KEY)?.trim() ||
    "ephemeral-oauth-dev-state";
  const body = Buffer.from(JSON.stringify(statePayload), "utf8").toString("base64url");
  const sig = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyOAuthState(
  token: string,
  secretOverride?: string,
): { organizationId: string; businessUnitId?: string | null; providerKey: string; nonce: string } | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const secret =
    (secretOverride ?? process.env.INTEGRATION_ENCRYPTION_KEY)?.trim() ||
    "ephemeral-oauth-dev-state";
  const expected = createHmac("sha256", secret).update(body).digest("base64url");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(sig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}
