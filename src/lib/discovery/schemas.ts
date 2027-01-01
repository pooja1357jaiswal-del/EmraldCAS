import { z } from "zod";

export const discoverySearchSchema = z.object({
  keyword: z
    .string()
    .trim()
    .min(2, "Enter at least 2 characters.")
    .max(200, "Search keyword is too long."),
  industry: z.string().trim().max(120).optional().or(z.literal("")),
  country: z.string().trim().max(120).optional().or(z.literal("")),
  state: z.string().trim().max(120).optional().or(z.literal("")),
  city: z.string().trim().max(120).optional().or(z.literal("")),
  websiteRequired: z.boolean().default(false),
  pageToken: z.string().trim().max(1000).optional().or(z.literal("")),
});
