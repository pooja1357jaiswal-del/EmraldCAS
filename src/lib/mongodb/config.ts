import "server-only";

import { z } from "zod";

const mongodbConfigSchema = z.object({
  uri: z
    .string({
      error: "MONGODB_URI is required.",
    })
    .trim()
    .min(1, "MONGODB_URI is required.")
    .refine(
      (value) =>
        value.startsWith("mongodb://") || value.startsWith("mongodb+srv://"),
      "MONGODB_URI must use mongodb:// or mongodb+srv://.",
    ),
  dbName: z
    .string({
      error: "MONGODB_DB_NAME is required.",
    })
    .trim()
    .min(1, "MONGODB_DB_NAME is required.")
    .regex(
      /^[A-Za-z0-9_.-]+$/,
      "MONGODB_DB_NAME may contain only letters, numbers, underscores, dots, and hyphens.",
    ),
});

export type MongoDbConfig = z.infer<typeof mongodbConfigSchema>;

export function getMongoDbConfig(): MongoDbConfig {
  const result = mongodbConfigSchema.safeParse({
    uri: process.env.MONGODB_URI,
    dbName: process.env.MONGODB_DB_NAME,
  });

  if (!result.success) {
    const messages = result.error.issues.map((issue) => issue.message);
    throw new Error(`MongoDB configuration error: ${messages.join(" ")}`);
  }

  return {
    uri: result.data.uri,
    dbName: result.data.dbName,
  };
}
