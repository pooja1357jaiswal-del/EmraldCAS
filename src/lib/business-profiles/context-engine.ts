import type { SupabaseClient } from "@supabase/supabase-js";

export interface BusinessAiContext {
  organizationId: string;
  businessProfileId: string;
  businessProfile: {
    name: string;
    businessType: string | null;
    industry: string | null;
    niche: string | null;
    description: string | null;
    website: string | null;
    country: string | null;
    timezone: string;
    currency: string;
    targetMarket: string | null;
    targetCustomerType: string | null;
    idealCustomerProfile: Record<string, unknown>;
    brandVoice: Record<string, unknown>;
    salesObjectives: string | null;
    qualificationCriteria: Record<string, unknown>;
    aiInstructions: string | null;
    approvedClaims: string[];
    prohibitedClaims: string[];
    usps: string[];
  };
  services: Array<{
    name: string;
    category: string | null;
    description: string | null;
    startingPrice: number | null;
    currency: string;
  }>;
  offers: Array<{
    name: string;
    description: string | null;
    price: number | null;
    currency: string;
  }>;
  prospectContext: Record<string, unknown> | null;
}

/**
 * Central Business Context Engine.
 * Strictly scopes all reads by both organizationId and businessProfileId
 * so one organization or profile never leaks into another's AI output.
 */
export async function getBusinessContextForAi(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessProfileId: string;
  prospectId?: string | null;
}): Promise<
  | { ok: true; context: BusinessAiContext }
  | { ok: false; statusCode: number; error: string }
> {
  const { data: profile, error: profileError } = await params.supabase
    .from("business_units")
    .select(
      "id, organization_id, name, business_type, industry, niche, description, website, country, timezone, currency, target_market, target_customer_type, ideal_customer_profile, brand_voice, sales_objectives, qualification_criteria, ai_instructions, approved_claims, prohibited_claims, usps",
    )
    .eq("id", params.businessProfileId)
    .eq("organization_id", params.organizationId)
    .maybeSingle();

  if (profileError) {
    return {
      ok: false,
      statusCode: 500,
      error: "Unable to load business profile context.",
    };
  }

  if (!profile) {
    return {
      ok: false,
      statusCode: 404,
      error: "Business profile not found for this organization.",
    };
  }

  const [servicesRes, offersRes, prospectRes] = await Promise.all([
    params.supabase
      .from("services")
      .select("name, category, description, starting_price, currency")
      .eq("organization_id", params.organizationId)
      .eq("business_unit_id", params.businessProfileId)
      .eq("status", "active")
      .limit(20),
    params.supabase
      .from("offers")
      .select("name, description, price, currency")
      .eq("organization_id", params.organizationId)
      .eq("business_unit_id", params.businessProfileId)
      .limit(10),
    params.prospectId
      ? params.supabase
          .from("prospects")
          .select("id, business_name, industry, city, country, website, qualification_status, lead_score, notes")
          .eq("id", params.prospectId)
          .eq("organization_id", params.organizationId)
          .eq("business_unit_id", params.businessProfileId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  return {
    ok: true,
    context: {
      organizationId: params.organizationId,
      businessProfileId: profile.id,
      businessProfile: {
        name: profile.name,
        businessType: profile.business_type ?? null,
        industry: profile.industry ?? null,
        niche: profile.niche ?? null,
        description: profile.description ?? null,
        website: profile.website ?? null,
        country: profile.country ?? null,
        timezone: profile.timezone ?? "UTC",
        currency: profile.currency ?? "USD",
        targetMarket: profile.target_market ?? null,
        targetCustomerType: profile.target_customer_type ?? null,
        idealCustomerProfile: (profile.ideal_customer_profile as Record<string, unknown>) ?? {},
        brandVoice: (profile.brand_voice as Record<string, unknown>) ?? {},
        salesObjectives: profile.sales_objectives ?? null,
        qualificationCriteria: (profile.qualification_criteria as Record<string, unknown>) ?? {},
        aiInstructions: profile.ai_instructions ?? null,
        approvedClaims: Array.isArray(profile.approved_claims) ? (profile.approved_claims as string[]) : [],
        prohibitedClaims: Array.isArray(profile.prohibited_claims) ? (profile.prohibited_claims as string[]) : [],
        usps: Array.isArray(profile.usps) ? (profile.usps as string[]) : [],
      },
      services: (servicesRes.data ?? []).map((s) => ({
        name: s.name,
        category: s.category ?? null,
        description: s.description ?? null,
        startingPrice: s.starting_price ?? null,
        currency: s.currency ?? "USD",
      })),
      offers: (offersRes.data ?? []).map((o) => ({
        name: o.name,
        description: o.description ?? null,
        price: o.price ?? null,
        currency: o.currency ?? "USD",
      })),
      prospectContext: (prospectRes.data as Record<string, unknown> | null) ?? null,
    },
  };
}
