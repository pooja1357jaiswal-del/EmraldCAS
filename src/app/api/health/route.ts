import { NextResponse } from "next/server";
import { checkMongoHealth } from "@/lib/mongodb/health";

export async function GET() {
  const mongo = await checkMongoHealth();
  return NextResponse.json({
    status: mongo.ok ? "healthy" : "degraded",
    database: mongo.ok ? "mongodb" : "mongodb-unavailable",
    timestamp: new Date().toISOString(),
  }, { status: mongo.ok ? 200 : 503 });
}
