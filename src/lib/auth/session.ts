import "server-only";

import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { cookies } from "next/headers";
import { getMongoDatabase } from "@/lib/mongodb/connection";
import { ObjectId } from "mongodb";
import type { WithId, Document } from "mongodb";
import {
  createSignedSessionPayload,
  verifySignedSessionToken,
  type SessionPayload,
} from "./session-token";

const COOKIE_NAME = "emrald-session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 8;

export type MongoUser = WithId<Document> & {
  email: string;
  name: string;
  passwordHash: string;
  status: "active" | "disabled";
  createdAt: Date;
  updatedAt: Date;
};

type AuthSessionDocument = {
  _id: string;
  userId: ObjectId;
  createdAt: Date;
  expiresAt: Date;
};

export function verifySignedSession(token: string): SessionPayload | null {
  return verifySignedSessionToken(token);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("base64");
  const hash = scryptSync(password, salt, 64).toString("base64");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;

  try {
    const actual = scryptSync(password, parts[1], 64);
    const expected = Buffer.from(parts[2], "base64");
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export async function createSession(userId: string): Promise<string> {
  const db = await getMongoDatabase();
  const sessionId = randomBytes(32).toString("base64url");
  const expiresAt = Date.now() + SESSION_MAX_AGE_SECONDS * 1000;

  await db.collection<AuthSessionDocument>("auth_sessions").insertOne({
    _id: sessionId,
    userId: new ObjectId(userId),
    createdAt: new Date(),
    expiresAt: new Date(expiresAt),
  });

  const token = createSignedSessionPayload(sessionId, userId, expiresAt);
  if (!token) throw new Error("Authentication configuration is incomplete.");

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });

  return token;
}

export async function clearSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (token) {
    const payload = verifySignedSession(token);
    if (payload) {
      const db = await getMongoDatabase();
      await db
        .collection<AuthSessionDocument>("auth_sessions")
        .deleteOne({ _id: payload.sessionId });
    }
  }
  cookieStore.set(COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function getSessionFromCookie(): Promise<SessionPayload | null> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = verifySignedSession(token);
  if (!payload) return null;

  const db = await getMongoDatabase();
  const session = await db
    .collection<AuthSessionDocument>("auth_sessions")
    .findOne({
      _id: payload.sessionId,
      userId: new ObjectId(payload.userId),
      expiresAt: { $gt: new Date() },
    });
  return session ? payload : null;
}
