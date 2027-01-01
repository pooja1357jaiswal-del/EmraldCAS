import "server-only";

import { getMongoDatabase } from "./connection";

export type MongoHealthResult =
  | {
      ok: true;
      database: string;
      ping: "ok";
    }
  | {
      ok: false;
      database: string | null;
      ping: "failed";
      errorCode: "configuration_error" | "connection_error";
      error: string;
    };

export async function checkMongoHealth(): Promise<MongoHealthResult> {
  let dbName: string | null = null;
  try {
    const db = await getMongoDatabase();
    dbName = db.databaseName;
    await db.command({ ping: 1 }, { timeoutMS: 5_000 });
    return {
      ok: true,
      database: dbName,
      ping: "ok",
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown MongoDB error.";
    const configurationError =
      message.toLowerCase().includes("mongodb_") ||
      message.toLowerCase().includes("configuration") ||
      message.toLowerCase().includes("required");

    return {
      ok: false,
      database: dbName,
      ping: "failed",
      errorCode: configurationError
        ? "configuration_error"
        : "connection_error",
      error:
        configurationError
          ? "MongoDB configuration is incomplete."
          : "MongoDB connection could not be verified.",
    };
  }
}
