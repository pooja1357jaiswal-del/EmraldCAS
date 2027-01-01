import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { processDueMeetingReminders } from "@/lib/meetings/reminder-service";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { timingSafeEqual } from "node:crypto";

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
  const authHeader = request.headers.get("authorization");
  const authorizedCron =
    Boolean(cronSecret) &&
    hasValidCronAuthorization(cronSecret ?? "", authHeader);

  if (authorizedCron) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { error: "SUPABASE_SERVICE_ROLE_KEY is required for cron execution." },
        { status: 503 },
      );
    }

    const adminSupabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const result = await processDueMeetingReminders({ supabase: adminSupabase });
    return NextResponse.json({ ok: true, mode: "cron", ...result });
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  } catch {
    return NextResponse.json({ error: "Permission required." }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient();
  const result = await processDueMeetingReminders({
    supabase,
    organizationId: authorized.membership.organization_id,
  });
  return NextResponse.json({ ok: true, mode: "manual", ...result });
}
