import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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

  const searchId = request.nextUrl.searchParams.get("searchId");
  if (!searchId) {
    return NextResponse.json({ error: "searchId is required." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("discovery_results")
    .select("id, provider, external_place_id, business_name, category, address, city, state, country, website, phone, rating, source_url, discovered_at, imported_prospect_id")
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .eq("discovery_search_id", searchId)
    .order("discovered_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      { error: "Discovery results could not be loaded. Verify database migrations." },
      { status: 500 },
    );
  }
  const discoveryResults = data ?? [];
  const { data: prospects } = await supabase
    .from("prospects")
    .select("id, business_name, website, phone, source_external_id")
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .is("archived_at", null);

  const normalizedPhone = (value: string | null) =>
    value ? value.replace(/[^\d+]/g, "") : null;
  const normalizedDomain = (value: string | null) => {
    if (!value) return null;
    try {
      const url = new URL(value.startsWith("http") ? value : `https://${value}`);
      return url.hostname.replace(/^www\./, "").toLowerCase();
    } catch {
      return null;
    }
  };

  const enriched = discoveryResults.map((result) => {
    const externalMatch = prospects?.find(
      (prospect) =>
        result.external_place_id &&
        prospect.source_external_id === result.external_place_id,
    );
    const domainMatch = prospects?.find((prospect) =>
      normalizedDomain(prospect.website) &&
      normalizedDomain(prospect.website) === normalizedDomain(result.website),
    );
    const resultPhone = normalizedPhone(result.phone);
    const phoneMatch = resultPhone
      ? prospects?.find(
          (prospect) =>
            normalizedPhone(prospect.phone) === resultPhone,
        )
      : null;
    const nameMatch = prospects?.find(
      (prospect) =>
        prospect.business_name.trim().toLowerCase() ===
        result.business_name.trim().toLowerCase(),
    );
    const crmProspect =
      externalMatch ?? domainMatch ?? phoneMatch ?? nameMatch ?? null;

    return {
      ...result,
      existing_crm_prospect_id: crmProspect?.id ?? null,
    };
  });

  return NextResponse.json({
    results: enriched,
    summary: {
      total: enriched.length,
      existingMatches: enriched.filter((result) => result.existing_crm_prospect_id).length,
      missingWebsite: enriched.filter((result) => !result.website).length,
      missingPhone: enriched.filter((result) => !result.phone).length,
    },
  });
}
