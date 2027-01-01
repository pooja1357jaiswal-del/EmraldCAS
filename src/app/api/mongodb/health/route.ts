import { NextResponse } from "next/server";
import { checkMongoHealth } from "@/lib/mongodb/health";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await checkMongoHealth();

  if (!result.ok) {
    return NextResponse.json(
      {
        status: "degraded",
        database: result.database,
        ping: "failed",
      },
      { status: 503 },
    );
  }

  return NextResponse.json({
    status: "healthy",
    database: result.database,
    ping: "ok",
  });
}
