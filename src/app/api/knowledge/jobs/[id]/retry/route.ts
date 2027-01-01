import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { retryKnowledgeProcessingJob } from "@/lib/knowledge/ingestion-service";

export async function POST(
  _request: NextRequest,
  contextRoute: { params: Promise<{ id: string }> },
) {
  let authorized;
  try {
    authorized = await requireOrganizationRole([
      "owner",
      "admin",
      "manager",
      "sales",
      "researcher",
    ]);
  } catch {
    return NextResponse.json(
      { error: "Permission required to retry processing jobs." },
      { status: 403 },
    );
  }

  const { id } = await contextRoute.params;
  const supabase = await createSupabaseServerClient();
  const result = await retryKnowledgeProcessingJob({
    supabase,
    organizationId: authorized.membership.organization_id,
    userId: authorized.user.id,
    jobId: id,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.statusCode ?? 400 },
    );
  }

  return NextResponse.json(result);
}
