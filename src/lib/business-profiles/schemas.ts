import { z } from "zod";

export const businessProfileUpsertSchema = z.object({
  profileId: z.string().uuid().optional().or(z.literal("")),
  name: z.string().trim().min(2, "Business profile name is required").max(160),
  businessType: z.string().trim().max(100).optional().or(z.literal("")),
  industry: z.string().trim().max(120).optional().or(z.literal("")),
  niche: z.string().trim().max(160).optional().or(z.literal("")),
  website: z.string().trim().max(300).optional().or(z.literal("")),
  logoUrl: z.string().trim().max(500).optional().or(z.literal("")),
  email: z.string().trim().max(200).optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  country: z.string().trim().max(100).optional().or(z.literal("")),
  state: z.string().trim().max(100).optional().or(z.literal("")),
  city: z.string().trim().max(100).optional().or(z.literal("")),
  timezone: z.string().trim().min(2).max(80).default("UTC"),
  currency: z.string().trim().min(3).max(10).default("USD"),
  description: z.string().trim().max(3000).optional().or(z.literal("")),
  companySize: z.string().trim().max(80).optional().or(z.literal("")),
  targetMarket: z.string().trim().max(300).optional().or(z.literal("")),
  targetCustomerType: z.string().trim().max(300).optional().or(z.literal("")),
  idealCustomerSummary: z.string().trim().max(2000).optional().or(z.literal("")),
  painPoints: z.string().trim().max(2000).optional().or(z.literal("")),
  pricingSummary: z.string().trim().max(2000).optional().or(z.literal("")),
  offersSummary: z.string().trim().max(2000).optional().or(z.literal("")),
  uspsText: z.string().trim().max(2000).optional().or(z.literal("")),
  competitorsText: z.string().trim().max(2000).optional().or(z.literal("")),
  brandTone: z.string().trim().max(200).optional().or(z.literal("")),
  salesObjectives: z.string().trim().max(2000).optional().or(z.literal("")),
  qualificationRules: z.string().trim().max(2000).optional().or(z.literal("")),
  aiInstructions: z.string().trim().max(4000).optional().or(z.literal("")),
  approvedClaimsText: z.string().trim().max(3000).optional().or(z.literal("")),
  prohibitedClaimsText: z.string().trim().max(3000).optional().or(z.literal("")),
  preferredChannels: z.string().trim().max(500).optional().or(z.literal("")),
  linkedinUrl: z.string().trim().max(300).optional().or(z.literal("")),
  instagramUrl: z.string().trim().max(300).optional().or(z.literal("")),
  completedStepId: z.string().trim().max(60).optional().or(z.literal("")),
  status: z.enum(["active", "inactive", "archived"]).default("active"),
});

export function splitLinesOrCommas(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/\r?\n|,/)
    .map((s) => s.trim())
    .filter(Boolean);
}
