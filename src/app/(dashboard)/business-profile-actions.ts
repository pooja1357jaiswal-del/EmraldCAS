"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import {
  businessProfileUpsertSchema,
  splitLinesOrCommas,
} from "@/lib/business-profiles/schemas";
import { computeOnboardingCompletionPercent } from "@/lib/business-profiles/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type BusinessProfileActionState = {
  error?: string;
  success?: string;
  profileId?: string;
};

function formValues(fd: FormData) {
  return Object.fromEntries(fd.entries());
}

export async function saveBusinessProfileAction(
  _prev: BusinessProfileActionState,
  formData: FormData,
): Promise<BusinessProfileActionState> {
  const parsed = businessProfileUpsertSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid business profile data.",
    };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  } catch {
    return { error: "Manager, admin, or owner permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  let existingSteps: string[] = [];
  if (parsed.data.profileId) {
    const { data: existing } = await supabase
      .from("business_units")
      .select("id, onboarding_completed_steps")
      .eq("id", parsed.data.profileId)
      .eq("organization_id", orgId)
      .maybeSingle();

    if (!existing) return { error: "Business profile not found." };
    existingSteps = Array.isArray(existing.onboarding_completed_steps)
      ? (existing.onboarding_completed_steps as string[])
      : [];
  }

  const nextSteps = parsed.data.completedStepId
    ? Array.from(new Set([...existingSteps, parsed.data.completedStepId]))
    : existingSteps;
  const completionPct = computeOnboardingCompletionPercent(nextSteps);

  const locationCombined = [parsed.data.city, parsed.data.state, parsed.data.country]
    .filter(Boolean)
    .join(", ");

  const record = {
    name: parsed.data.name,
    business_type: parsed.data.businessType || null,
    industry: parsed.data.industry || null,
    niche: parsed.data.niche || null,
    website: parsed.data.website || null,
    logo_url: parsed.data.logoUrl || null,
    email: parsed.data.email || null,
    phone: parsed.data.phone || null,
    location: locationCombined || null,
    country: parsed.data.country || null,
    state: parsed.data.state || null,
    city: parsed.data.city || null,
    timezone: parsed.data.timezone,
    currency: parsed.data.currency,
    description: parsed.data.description || null,
    company_size: parsed.data.companySize || null,
    target_market: parsed.data.targetMarket || null,
    target_customer_type: parsed.data.targetCustomerType || null,
    ideal_customer_profile: {
      summary: parsed.data.idealCustomerSummary || "",
      painPoints: splitLinesOrCommas(parsed.data.painPoints),
    },
    pricing_packages: parsed.data.pricingSummary
      ? [{ summary: parsed.data.pricingSummary }]
      : [],
    offers_promotions: parsed.data.offersSummary
      ? [{ summary: parsed.data.offersSummary }]
      : [],
    usps: splitLinesOrCommas(parsed.data.uspsText),
    competitors: splitLinesOrCommas(parsed.data.competitorsText),
    brand_voice: { tone: parsed.data.brandTone || "" },
    communication_preferences: {
      channels: splitLinesOrCommas(parsed.data.preferredChannels),
    },
    sales_objectives: parsed.data.salesObjectives || null,
    qualification_criteria: { rules: parsed.data.qualificationRules || "" },
    ai_instructions: parsed.data.aiInstructions || null,
    approved_claims: splitLinesOrCommas(parsed.data.approvedClaimsText),
    prohibited_claims: splitLinesOrCommas(parsed.data.prohibitedClaimsText),
    social_links: {
      linkedin: parsed.data.linkedinUrl || "",
      instagram: parsed.data.instagramUrl || "",
    },
    onboarding_completed_steps: nextSteps,
    onboarding_completion_percent: completionPct,
    status: parsed.data.status,
  };

  if (parsed.data.profileId) {
    const { error } = await supabase
      .from("business_units")
      .update(record)
      .eq("id", parsed.data.profileId)
      .eq("organization_id", orgId);
    if (error) return { error: error.message };

    revalidatePath("/business-units");
    revalidatePath("/");
    return {
      success: `Business profile updated (${completionPct}% onboarding complete).`,
      profileId: parsed.data.profileId,
    };
  }

  const slug = parsed.data.name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

  if (!slug) return { error: "Enter a usable business profile name." };

  const { data: created, error } = await supabase
    .from("business_units")
    .insert({
      ...record,
      organization_id: orgId,
      slug,
      settings: {},
    })
    .select("id")
    .single();

  if (error || !created) {
    return { error: error?.message ?? "Failed to create business profile." };
  }

  const cookieStore = await cookies();
  cookieStore.set("emrald-active-business-unit", created.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });

  revalidatePath("/business-units");
  revalidatePath("/");
  return {
    success: "Business profile created and activated.",
    profileId: created.id,
  };
}

export async function archiveBusinessProfileAction(
  profileId: string,
): Promise<BusinessProfileActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin"]);
  } catch {
    return { error: "Owner or admin permission required." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("business_units")
    .update({ status: "archived" })
    .eq("id", profileId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: error.message };
  revalidatePath("/business-units");
  return { success: "Business profile archived." };
}
