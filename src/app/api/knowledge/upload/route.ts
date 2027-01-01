import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ingestUploadedKnowledgeDocument } from "@/lib/knowledge/ingestion-service";
import {
  knowledgeStatusEnum,
  knowledgeVisibilityEnum,
  splitCommaTags,
} from "@/lib/knowledge/schemas";

export async function POST(request: NextRequest) {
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
      { error: "Authentication or write permission required." },
      { status: 403 },
    );
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return NextResponse.json(
      { error: "Select an active business unit first." },
      { status: 400 },
    );
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json(
      { error: "Multipart form data is required." },
      { status: 400 },
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Select a file to upload." },
      { status: 400 },
    );
  }

  const title = String(formData.get("title") ?? "").trim() || file.name;
  const description = String(formData.get("description") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim();
  const source = String(formData.get("source") ?? "").trim();
  const authorAttribution = String(
    formData.get("authorAttribution") ?? "",
  ).trim();
  const tagsRaw = String(formData.get("tags") ?? "").trim();

  if (category.length < 2) {
    return NextResponse.json(
      { error: "Select a valid knowledge category." },
      { status: 400 },
    );
  }

  const visibility = knowledgeVisibilityEnum.safeParse(
    formData.get("visibility") ?? "business_unit",
  );
  const status = knowledgeStatusEnum.safeParse(
    formData.get("status") ?? "draft",
  );

  if (!visibility.success || !status.success) {
    return NextResponse.json(
      { error: "Invalid visibility or approval status." },
      { status: 400 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const supabase = await createSupabaseServerClient();

  const result = await ingestUploadedKnowledgeDocument({
    supabase,
    organizationId: authorized.membership.organization_id,
    activeBusinessUnitId: context.activeUnit.id,
    userId: authorized.user.id,
    fileName: file.name,
    mimeType: file.type,
    buffer,
    title,
    description: description || undefined,
    category,
    source: source || undefined,
    authorAttribution: authorAttribution || undefined,
    tags: splitCommaTags(tagsRaw),
    visibility: visibility.data,
    status: status.data,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.statusCode ?? 400 },
    );
  }

  return NextResponse.json(result, { status: 201 });
}
