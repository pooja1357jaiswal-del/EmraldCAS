import { z } from "zod";

export const qualificationStatuses = [
  "new",
  "researching",
  "researched",
  "qualified",
  "disqualified",
  "nurture",
  "contacted",
  "converted",
] as const;

export const prospectSchema = z.object({
  business_name: z.string().trim().min(2).max(160),
  website: z.string().trim().url("Enter a valid URL").optional().or(z.literal("")),
  industry: z.string().trim().max(120).optional().or(z.literal("")),
  business_type: z.string().trim().max(120).optional().or(z.literal("")),
  description: z.string().trim().max(3000).optional().or(z.literal("")),
  location: z.string().trim().max(250).optional().or(z.literal("")),
  city: z.string().trim().max(120).optional().or(z.literal("")),
  state: z.string().trim().max(120).optional().or(z.literal("")),
  country: z.string().trim().max(120).optional().or(z.literal("")),
  postal_code: z.string().trim().max(20).optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  email: z.email("Enter a valid email").optional().or(z.literal("")),
  google_maps_url: z.string().trim().url("Enter a valid URL").optional().or(z.literal("")),
  linkedin_url: z.string().trim().url("Enter a valid URL").optional().or(z.literal("")),
  instagram_url: z.string().trim().url("Enter a valid URL").optional().or(z.literal("")),
  facebook_url: z.string().trim().url("Enter a valid URL").optional().or(z.literal("")),
  source: z.string().trim().max(120).optional().or(z.literal("")),
  source_url: z.string().trim().url("Enter a valid URL").optional().or(z.literal("")),
  source_external_id: z.string().trim().max(200).optional().or(z.literal("")),
  qualification_status: z.enum(qualificationStatuses),
  lead_score: z.coerce.number().int().min(0).max(100).default(0),
  assigned_to: z.string().uuid("Select a valid team member").optional().or(z.literal("")),
  notes: z.string().trim().max(5000).optional().or(z.literal("")),
  next_follow_up_at: z.string().datetime({ offset: true }).optional().or(z.literal("")),
  verification_status: z.enum(["unverified", "pending", "verified", "rejected"]),
  contact_name: z.string().trim().max(160).optional().or(z.literal("")),
  designation: z.string().trim().max(160).optional().or(z.literal("")),
  contact_phone: z.string().trim().max(40).optional().or(z.literal("")),
  contact_email: z.email("Enter a valid contact email").optional().or(z.literal("")),
  contact_linkedin_url: z.string().trim().url("Enter a valid URL").optional().or(z.literal("")),
});

export const contactSchema = z.object({
  full_name: z.string().trim().min(2).max(160),
  designation: z.string().trim().max(160).optional().or(z.literal("")),
  email: z.email("Enter a valid email").optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  linkedin_url: z.string().trim().url("Enter a valid URL").optional().or(z.literal("")),
  is_primary: z.enum(["true", "false"]).default("false"),
});

export const activitySchema = z.object({
  activity_type: z.enum([
    "call",
    "email",
    "whatsapp",
    "instagram_message",
    "follow_up",
    "meeting",
    "research_completed",
    "note",
    "stage_changed",
  ]),
  title: z.string().trim().min(2).max(180),
  description: z.string().trim().max(5000).optional().or(z.literal("")),
  outcome: z.string().trim().max(500).optional().or(z.literal("")),
  occurred_at: z.string().datetime({ offset: true }).optional().or(z.literal("")),
  contact_id: z.string().uuid().optional().or(z.literal("")),
});
