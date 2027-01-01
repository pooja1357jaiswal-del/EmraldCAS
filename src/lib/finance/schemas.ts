import { z } from "zod";
import { SUPPORTED_CURRENCIES } from "../deals/types";

export const invoiceItemSchema = z.object({
  serviceId: z.string().uuid().optional().or(z.literal("")),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
  hsnSac: z.string().trim().max(30).optional().or(z.literal("")),
  quantity: z.coerce.number().positive().default(1),
  unitPrice: z.coerce.number().min(0).default(0),
  discountPercent: z.coerce.number().min(0).max(100).default(0),
  taxRatePercent: z.coerce.number().min(0).max(100).default(0),
});

export const createInvoiceSchema = z.object({
  clientId: z.string().uuid("Select a client"),
  dealId: z.string().uuid().optional().or(z.literal("")),
  proposalId: z.string().uuid().optional().or(z.literal("")),
  currency: z.enum(SUPPORTED_CURRENCIES).default("INR"),
  invoiceDate: z.string().min(1),
  dueDate: z.string().min(1),
  billingLegalName: z.string().trim().max(200).optional().or(z.literal("")),
  billingGstin: z.string().trim().max(30).optional().or(z.literal("")),
  billingAddress: z.string().trim().max(1000).optional().or(z.literal("")),
  placeOfSupply: z.string().trim().max(120).optional().or(z.literal("")),
  supplierGstin: z.string().trim().max(30).optional().or(z.literal("")),
  isInterState: z.boolean().default(false),
  taxMode: z.enum(["exclusive", "inclusive", "exempt"]).default("exclusive"),
  paymentTerms: z.string().trim().max(1000).optional().or(z.literal("")),
  notesPublic: z.string().trim().max(2000).optional().or(z.literal("")),
  internalNotes: z.string().trim().max(2000).optional().or(z.literal("")),
  items: z.array(invoiceItemSchema).min(1, "Add at least one invoice line item"),
});

export const recordPaymentSchema = z.object({
  invoiceId: z.string().uuid(),
  amount: z.coerce.number().positive("Amount must be greater than zero"),
  paymentMethod: z.enum(["bank_transfer", "upi", "card", "cash", "razorpay", "stripe", "other"]),
  transactionReference: z.string().trim().max(160).optional().or(z.literal("")),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
  idempotencyKey: z.string().trim().max(120).optional().or(z.literal("")),
});

export const refundSchema = z.object({
  paymentId: z.string().uuid(),
  amount: z.coerce.number().positive(),
  reason: z.string().trim().min(3, "Refund reason is required").max(500),
});

export const createSubscriptionSchema = z.object({
  clientId: z.string().uuid(),
  serviceId: z.string().uuid().optional().or(z.literal("")),
  name: z.string().trim().min(2).max(160),
  billingInterval: z.enum(["monthly", "quarterly", "half_yearly", "annual"]),
  amount: z.coerce.number().positive(),
  currency: z.enum(SUPPORTED_CURRENCIES).default("INR"),
  startDate: z.string().min(1),
  mandateAuthorized: z.boolean().default(false),
});

export const createOnboardingTaskSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  dueDate: z.string().optional().or(z.literal("")),
});
