import { createHash, randomBytes } from "node:crypto";

export function generateProposalShareToken(): {
  rawToken: string;
  tokenHash: string;
} {
  const rawToken = randomBytes(24).toString("base64url");
  return { rawToken, tokenHash: hashProposalShareToken(rawToken) };
}

export function hashProposalShareToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}
