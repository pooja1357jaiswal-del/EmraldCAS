import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { discoverySearchSchema } from "@/lib/discovery/schemas";
import { runDiscoverySearch } from "@/lib/discovery/discovery-service";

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
    return NextResponse.json(
      { error: "Select an active business unit first." },
      { status: 400 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = discoverySearchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid search." },
      { status: 400 },
    );
  }

  const providerResult = await runDiscoverySearch(parsed.data);
  if (!providerResult.ok) {
    return NextResponse.json(
      { error: providerResult.error },
      { status: 502 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: search, error: searchError } = await supabase
    .from("discovery_searches")
    .insert({
      organization_id: authorized.membership.organization_id,
      business_unit_id: context.activeUnit.id,
      created_by: authorized.user.id,
      search_keyword: parsed.data.keyword,
      industry: parsed.data.industry || null,
      country: parsed.data.country || null,
      state: parsed.data.state || null,
      city: parsed.data.city || null,
      provider: "google_places",
      status: "completed",
      results_count: providerResult.data.results.length,
    })
    .select("id")
    .single();

  if (searchError || !search) {
    return NextResponse.json(
      {
        error:
          "Discovery provider returned results, but the search could not be stored. Verify database migrations.",
      },
      { status: 500 },
    );
  }

  const resultRows = providerResult.data.results.map((result) => ({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    discovery_search_id: search.id,
    provider: result.provider,
    external_place_id: result.externalPlaceId,
    business_name: result.businessName,
    category: result.category,
    address: result.address,
    city: result.city,
    state: result.state,
    country: result.country,
    website: result.website,
    phone: result.phone,
    rating: result.rating,
    source_url: result.sourceUrl,
    raw_provider_data: result.rawProviderData,
  }));

  if (resultRows.length > 0) {
    const { error: resultsError } = await supabase
      .from("discovery_results")
      .upsert(resultRows, {
        onConflict:
          "organization_id,business_unit_id,provider,external_place_id",
        ignoreDuplicates: true,
      });

    if (resultsError) {
      return NextResponse.json(
        { error: "Search was saved, but discovery results could not be stored." },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({
    searchId: search.id,
    totalResults: providerResult.data.results.length,
    nextPageToken: providerResult.data.nextPageToken,
  });
}
