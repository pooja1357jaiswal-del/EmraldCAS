export const BUSINESS_PROFILE_ONBOARDING_STEPS = [
  { id: "identity", title: "Business identity", optional: false },
  { id: "industry", title: "Industry and niche", optional: false },
  { id: "services", title: "Products and services", optional: true },
  { id: "pricing", title: "Pricing and offers", optional: true },
  { id: "icp", title: "Ideal customers", optional: true },
  { id: "voice", title: "Brand voice and messaging", optional: true },
  { id: "sales", title: "Sales process", optional: true },
  { id: "ai", title: "AI instructions and knowledge", optional: true },
  { id: "channels", title: "Integrations and channels", optional: true },
  { id: "review", title: "Review and activate", optional: false },
] as const;

export const BUSINESS_TYPES = [
  "Agency",
  "B2B SaaS",
  "Healthcare / Clinic",
  "Solar / CleanTech",
  "Consulting / Advisory",
  "E-commerce / Retail",
  "Local Service Business",
  "Freelancer / Solo Founder",
  "Other",
] as const;

export interface UniversalBusinessProfile {
  id: string;
  organization_id: string;
  name: string;
  slug: string;
  business_type: string | null;
  industry: string | null;
  niche: string | null;
  website: string | null;
  logo_url: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  timezone: string;
  currency: string;
  description: string | null;
  company_size: string | null;
  target_market: string | null;
  target_customer_type: string | null;
  ideal_customer_profile: Record<string, unknown>;
  pricing_packages: unknown[];
  offers_promotions: unknown[];
  usps: string[];
  competitors: string[];
  brand_voice: Record<string, unknown>;
  communication_preferences: Record<string, unknown>;
  sales_objectives: string | null;
  qualification_criteria: Record<string, unknown>;
  pipeline_config: Record<string, unknown>;
  ai_instructions: string | null;
  approved_claims: string[];
  prohibited_claims: string[];
  social_links: Record<string, unknown>;
  onboarding_completed_steps: string[];
  onboarding_completion_percent: number;
  status: "active" | "inactive" | "archived";
  created_at: string;
  updated_at: string;
}

export function computeOnboardingCompletionPercent(completedSteps: string[]): number {
  const total = BUSINESS_PROFILE_ONBOARDING_STEPS.length;
  const unique = new Set(completedSteps);
  return Math.min(100, Math.round((unique.size / total) * 100));
}
