import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(
  _request: NextRequest,
  contextRoute: { params: Promise<{ id: string }> },
) {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  const { id } = await contextRoute.params;
  const supabase = await createSupabaseServerClient();
  const { data: doc, error } = await supabase
    .from("knowledge_documents")
    .select(
      "id, title, file_name, mime_type, storage_path, content, visibility, created_by",
    )
    .eq("id", id)
    .eq("organization_id", authorized.membership.organization_id)
    .maybeSingle();

  if (error || !doc) {
    return NextResponse.json(
      { error: "Knowledge document not found or access denied." },
      { status: 404 },
    );
  }

  if (doc.visibility === "private" && doc.created_by !== authorized.user.id) {
    return NextResponse.json(
      { error: "You do not have access to this private document." },
      { status: 403 },
    );
  }

  if (doc.storage_path) {
    const { data: fileBlob, error: downloadError } = await supabase.storage
      .from("knowledge-documents")
      .download(doc.storage_path);

    if (!downloadError && fileBlob) {
      const arrayBuffer = await fileBlob.arrayBuffer();
      const safeName = (doc.file_name || `${doc.title}.bin`).replace(
        /[^a-zA-Z0-9._-]/g,
        "_",
      );
      return new NextResponse(arrayBuffer, {
        status: 200,
        headers: {
          "Content-Type": doc.mime_type || "application/octet-stream",
          "Content-Disposition": `attachment; filename="${safeName}"`,
          "Cache-Control": "no-store",
        },
      });
    }
  }

  const safeTxtName = `${doc.title.replace(/[^a-zA-Z0-9._-]/g, "_")}.txt`;
  return new NextResponse(doc.content ?? "", {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeTxtName}"`,
      "Cache-Control": "no-store",
    },
  });
}
