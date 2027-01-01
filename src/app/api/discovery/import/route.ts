import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const importSchema = z.object({
  resultIds: z.array(z.string().uuid()).min(1).max(100),
});

function normalizePhone(value: string | null) {
  if (!value) return null;
  return value.replace(/[^\d+]/g, "") || null;
}

function normalizeDomain(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value.startsWith("http") ? value : `https://${value}`);
    return url.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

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
      { error: "Authentication or organization permission required." },
      { status: 401 },
    );
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) {
    return NextResponse.json({ error: "Active business unit required." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = importSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid import request." },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: results, error: resultsError } = await supabase
    .from("discovery_results")
    .select("id, external_place_id, business_name, category, address, city, state, country, website, phone, source_url")
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .in("id", parsed.data.resultIds)
    .is("imported_prospect_id", null);

  if (resultsError) {
    return NextResponse.json(
      { error: "Discovery results could not be loaded for import." },
      { status: 500 },
    );
  }

  let imported = 0;
  let duplicates = 0;
  let failed = 0;
  const importedIds: string[] = [];
  const importedResultIds: string[] = [];

  for (const result of results ?? []) {
    const domain = normalizeDomain(result.website);
    const phone = normalizePhone(result.phone);
    const orFilters = [
      `business_name.ilike.${result.business_name}`,
      phone ? `phone.eq.${phone}` : null,
      domain
        ? `website.ilike.%${domain}%`
        : null,
    ].filter(Boolean);

    const { data: existing } = await supabase
      .from("prospects")
      .select("id")
      .eq("organization_id", authorized.membership.organization_id)
      .eq("business_unit_id", context.activeUnit.id)
      .is("archived_at", null)
      .or(orFilters.join(","))
      .limit(1);

    if ((existing ?? []).length > 0) {
      duplicates += 1;
      continue;
    }

    const { data: prospect, error: prospectError } = await supabase
      .from("prospects")
      .insert({
        organization_id: authorized.membership.organization_id,
        business_unit_id: context.activeUnit.id,
        business_name: result.business_name,
        website: result.website,
        industry: result.category,
        location: result.address,
        city: result.city,
        state: result.state,
        country: result.country,
        phone,
        source: "google_places",
        source_url: result.source_url,
        source_external_id: result.external_place_id,
        qualification_status: "new",
        verification_status: "unverified",
        lead_score: 0,
      })
      .select("id")
      .single();

    if (prospectError || !prospect) {
      failed += 1;
      continue;
    }

    const { error: updateError } = await supabase
      .from("discovery_results")
      .update({ imported_prospect_id: prospect.id })
      .eq("id", result.id)
      .eq("organization_id", authorized.membership.organization_id)
      .eq("business_unit_id", context.activeUnit.id);

    if (updateError) {
      failed += 1;
    } else {
      imported += 1;
      importedIds.push(prospect.id);
      importedResultIds.push(result.id);
      await supabase.from("activities").insert({
        organization_id: authorized.membership.organization_id,
        business_unit_id: context.activeUnit.id,
        prospect_id: prospect.id,
        activity_type: "prospect_added",
        title: "Prospect imported from discovery",
        description: "Imported from an authorized Google Places result.",
        performed_by: authorized.user.id,
      });
    }
  }

  return NextResponse.json({
    imported,
    duplicates,
    failed,
    importedProspectIds: importedIds,
    importedResultIds,
  });
}
