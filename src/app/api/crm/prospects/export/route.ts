import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function csvEscape(value: unknown) {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return NextResponse.json({ error: "Active business unit required." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const searchParams = request.nextUrl.searchParams;
  let query = supabase
    .from("prospects")
    .select("business_name,website,industry,business_type,location,city,state,country,phone,email,source,qualification_status,lead_score,next_follow_up_at,created_at")
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(5000);

  const status = searchParams.get("qualification_status");
  const source = searchParams.get("source");
  const search = searchParams.get("q");
  if (status) query = query.eq("qualification_status", status);
  if (source) query = query.eq("source", source);
  if (search) {
    const term = search.replace(/[%_,]/g, "").trim();
    if (term) {
      query = query.or(`business_name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%,website.ilike.%${term}%`);
    }
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: "Prospects could not be exported." }, { status: 500 });
  }

  const headers = [
    "business_name",
    "website",
    "industry",
    "business_type",
    "location",
    "city",
    "state",
    "country",
    "phone",
    "email",
    "source",
    "qualification_status",
    "lead_score",
    "next_follow_up_at",
    "created_at",
  ];

  const lines = [
    headers.map(csvEscape).join(","),
    ...(data ?? []).map((row) =>
      headers.map((header) => csvEscape(row[header as keyof typeof row])).join(","),
    ),
  ];

  return new NextResponse(lines.join("\r\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="emrald-cas-prospects.csv"',
    },
  });
}
