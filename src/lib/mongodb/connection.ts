import "server-only";

import { MongoClient, type Db, type MongoClientOptions } from "mongodb";
import { setDefaultResultOrder } from "node:dns";
import { getMongoDbConfig } from "./config";

setDefaultResultOrder("ipv4first");

declare global {
  var __emraldMongoClientPromise: Promise<MongoClient> | undefined;
}

const options: MongoClientOptions = {
  maxPoolSize: 10,
  minPoolSize: 1,
  serverSelectionTimeoutMS: 8_000,
  connectTimeoutMS: 8_000,
  socketTimeoutMS: 30_000,
  retryWrites: true,
};

export async function getMongoClient(): Promise<MongoClient> {
  const { uri } = getMongoDbConfig();

  if (process.env.NODE_ENV !== "production") {
    if (!global.__emraldMongoClientPromise) {
      global.__emraldMongoClientPromise = new MongoClient(
        uri,
        options,
      ).connect();
    }
    return global.__emraldMongoClientPromise;
  }

  if (!global.__emraldMongoClientPromise) {
    global.__emraldMongoClientPromise = new MongoClient(
      uri,
      options,
    ).connect();
  }
  return global.__emraldMongoClientPromise;
}

export async function getMongoDatabase(): Promise<Db> {
  const { dbName } = getMongoDbConfig();
  const client = await getMongoClient();
  return client.db(dbName);
}

export async function closeMongoClient(): Promise<void> {
  if (!global.__emraldMongoClientPromise) return;
  try {
    const client = await global.__emraldMongoClientPromise;
    await client.close();
  } finally {
    global.__emraldMongoClientPromise = undefined;
  }
}
