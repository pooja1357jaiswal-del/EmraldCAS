import { z } from "zod";

export const businessUnitSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
  industry: z.string().trim().max(120).optional().or(z.literal("")),
  website: z.string().trim().url("Enter a valid URL").optional().or(z.literal("")),
  logo_url: z.string().trim().url("Enter a valid URL").optional().or(z.literal("")),
  email: z.email("Enter a valid email").optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  location: z.string().trim().max(250).optional().or(z.literal("")),
  status: z.enum(["active", "inactive", "archived"]),
});
