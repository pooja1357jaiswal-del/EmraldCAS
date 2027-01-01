import { createClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { runFollowUpScheduler } from "@/lib/follow-ups/scheduler-service";
import { getPublicSupabaseEnvironment } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function hasValidCronAuthorization(secret: string, header: string | null) {
  if (!header?.startsWith("Bearer ")) return false;
  const expected = Buffer.from(`Bearer ${secret}`, "utf8");
  const actual = Buffer.from(header, "utf8");
  return (
    expected.length === actual.length &&
    timingSafeEqual(expected, actual)
  );
}

export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization")?.trim();
  const authorizedCron =
    Boolean(cronSecret) &&
    hasValidCronAuthorization(cronSecret ?? "", authHeader ?? null);

  // Mode 1: Production Cron Worker authenticated by CRON_SECRET + SUPABASE_SERVICE_ROLE_KEY
  if (authorizedCron) {
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!serviceRoleKey) {
      return NextResponse.json(
        {
          error:
            "SUPABASE_SERVICE_ROLE_KEY is required for background cron scheduler execution.",
        },
        { status: 503 },
      );
    }

    const publicEnv = getPublicSupabaseEnvironment();
    const adminClient = createClient(
      publicEnv.NEXT_PUBLIC_SUPABASE_URL,
      serviceRoleKey,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );

    const summary = await runFollowUpScheduler({ supabase: adminClient });
    return NextResponse.json({ ok: true, mode: "cron", summary });
  }

  // Mode 2: Authenticated Manager/Admin manual scheduler pass scoped to active org & BU
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  } catch {
    return NextResponse.json(
      { error: "Authorized manager/admin session or CRON_SECRET required." },
      { status: 401 },
    );
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return NextResponse.json(
      { error: "Active business unit required." },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const summary = await runFollowUpScheduler({
    supabase,
    organizationId: authorized.membership.organization_id,
    businessUnitId: context.activeUnit.id,
  });

  return NextResponse.json({ ok: true, mode: "manual", summary });
}
