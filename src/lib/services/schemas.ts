import { z } from "zod";

export const serviceSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).optional().or(z.literal("")),
  category: z.string().trim().max(120).optional().or(z.literal("")),
  target_customer: z.string().trim().max(200).optional().or(z.literal("")),
  pricing_model: z.string().trim().max(120).optional().or(z.literal("")),
  starting_price: z.coerce.number().nonnegative().optional(),
  currency: z.string().trim().min(3).max(3).default("INR"),
  status: z.enum(["active", "inactive", "archived"]),
});

export const offerSchema = z.object({
  service_id: z.string().uuid(),
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).optional().or(z.literal("")),
  deliverables: z.string().trim().max(4000).optional().or(z.literal("")),
  price: z.coerce.number().nonnegative().optional(),
  currency: z.string().trim().min(3).max(3).default("INR"),
  validity_days: z.coerce.number().int().positive().optional(),
  status: z.enum(["draft", "active", "inactive", "archived"]),
});
