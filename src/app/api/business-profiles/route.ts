import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationMembership, requireOrganizationRole } from "@/lib/auth/authorization";
import { businessProfileUpsertSchema } from "@/lib/business-profiles/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("business_units")
    .select("*")
    .eq("organization_id", authorized.membership.organization_id)
    .order("name", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ profiles: data ?? [] });
}

export async function POST(request: NextRequest) {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  } catch {
    return NextResponse.json({ error: "Permission required." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = businessProfileUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payload." },
      { status: 400 },
    );
  }

  const slug = parsed.data.name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("business_units")
    .insert({
      organization_id: authorized.membership.organization_id,
      name: parsed.data.name,
      slug: slug || `profile-${Date.now()}`,
      business_type: parsed.data.businessType || null,
      industry: parsed.data.industry || null,
      niche: parsed.data.niche || null,
      timezone: parsed.data.timezone,
      currency: parsed.data.currency,
      status: parsed.data.status,
      settings: {},
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, profile: data });
}
