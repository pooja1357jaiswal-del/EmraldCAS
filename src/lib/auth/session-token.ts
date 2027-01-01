import { createHmac, timingSafeEqual } from "node:crypto";

export type SessionPayload = {
  sessionId: string;
  userId: string;
  expiresAt: number;
};

function getSessionSecret(): string {
  const secret = process.env.AUTH_SESSION_SECRET?.trim();
  if (!secret || secret.length < 32) return "";
  return secret;
}

function sign(value: string): string {
  const secret = getSessionSecret();
  if (!secret) return "";
  return createHmac("sha256", secret).update(value).digest("base64url");
}

export function createSignedSessionPayload(
  sessionId: string,
  userId: string,
  expiresAt: number,
): string {
  const encodedPayload = Buffer.from(
    JSON.stringify({ sessionId, userId, expiresAt }),
  ).toString("base64url");
  const signature = sign(encodedPayload);
  return signature ? `${encodedPayload}.${signature}` : "";
}

export function verifySignedSessionToken(token: string): SessionPayload | null {
  const separator = token.lastIndexOf(".");
  if (separator <= 0) return null;
  const secret = getSessionSecret();
  if (!secret) return null;

  try {
    const encodedPayload = token.slice(0, separator);
    const signature = token.slice(separator + 1);
    const expected = sign(encodedPayload);
    const actualBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expected);
    if (
      actualBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(actualBuffer, expectedBuffer)
    ) {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as Partial<SessionPayload>;
    if (
      typeof payload.sessionId !== "string" ||
      typeof payload.userId !== "string" ||
      typeof payload.expiresAt !== "number" ||
      payload.expiresAt <= Date.now()
    ) {
      return null;
    }
    return payload as SessionPayload;
  } catch {
    return null;
  }
}
