import { z } from "zod";
import { SUPPORTED_CURRENCIES } from "./types";

export const createDealSchema = z.object({
  dealId: z.string().uuid().optional().or(z.literal("")),
  title: z.string().trim().min(2, "Deal title is required").max(200),
  prospectId: z.string().uuid("Select a valid prospect"),
  primaryContactId: z.string().uuid().optional().or(z.literal("")),
  serviceId: z.string().uuid().optional().or(z.literal("")),
  pipelineStageId: z.string().uuid("Select a pipeline stage"),
  estimatedValue: z.coerce.number().min(0).default(0),
  currency: z.enum(SUPPORTED_CURRENCIES).default("INR"),
  probability: z.coerce.number().int().min(0).max(100).default(20),
  expectedCloseDate: z.string().optional().or(z.literal("")),
  assignedTo: z.string().uuid().optional().or(z.literal("")),
  source: z.string().trim().max(120).optional().or(z.literal("")),
  competitors: z.string().trim().max(500).optional().or(z.literal("")),
  decisionMakerInfo: z.string().trim().max(500).optional().or(z.literal("")),
  budgetInfo: z.string().trim().max(500).optional().or(z.literal("")),
  nextAction: z.string().trim().max(500).optional().or(z.literal("")),
  notes: z.string().trim().max(4000).optional().or(z.literal("")),
});

export const closeDealWonSchema = z.object({
  dealId: z.string().uuid(),
  finalAgreedValue: z.coerce.number().min(0),
  actualCloseDate: z.string().optional().or(z.literal("")),
});

export const closeDealLostSchema = z.object({
  dealId: z.string().uuid(),
  lossReason: z.string().trim().min(2, "Loss reason is required").max(200),
  lossCompetitor: z.string().trim().max(200).optional().or(z.literal("")),
  lossNotes: z.string().trim().max(2000).optional().or(z.literal("")),
});

export const proposalItemSchema = z.object({
  serviceId: z.string().uuid().optional().or(z.literal("")),
  title: z.string().trim().min(1, "Item title required").max(200),
  description: z.string().trim().max(1500).optional().or(z.literal("")),
  billingCycle: z.enum(["one_time", "monthly", "annual"]).default("one_time"),
  quantity: z.coerce.number().positive().default(1),
  unitPrice: z.coerce.number().min(0).default(0),
  discountPercent: z.coerce.number().min(0).max(100).default(0),
  taxRatePercent: z.coerce.number().min(0).max(100).default(0),
});

export const createProposalSchema = z.object({
  dealId: z.string().uuid(),
  title: z.string().trim().min(2).max(200),
  currency: z.enum(SUPPORTED_CURRENCIES).default("INR"),
  validUntil: z.string().optional().or(z.literal("")),
  paymentTerms: z.string().trim().max(2000).optional().or(z.literal("")),
  termsAndConditions: z.string().trim().max(4000).optional().or(z.literal("")),
  executiveSummary: z.string().trim().max(3000).optional().or(z.literal("")),
  scopeOfWork: z.string().trim().max(4000).optional().or(z.literal("")),
  items: z.array(proposalItemSchema).min(1, "Add at least one line item"),
});

export const negotiationRecordSchema = z.object({
  dealId: z.string().uuid(),
  proposalId: z.string().uuid().optional().or(z.literal("")),
  topic: z.string().trim().min(2).max(200),
  prospectObjection: z.string().trim().max(2000).optional().or(z.literal("")),
  originalAmount: z.coerce.number().min(0).optional(),
  requestedPrice: z.coerce.number().min(0).optional(),
  proposedDiscountPercent: z.coerce.number().min(0).max(100).optional(),
  revisedAmount: z.coerce.number().min(0).optional(),
  currency: z.enum(SUPPORTED_CURRENCIES).default("INR"),
  commercialConcern: z.string().trim().max(1500).optional().or(z.literal("")),
  negotiationNotes: z.string().trim().max(2500).optional().or(z.literal("")),
  salespersonResponse: z.string().trim().max(2500).optional().or(z.literal("")),
  outcome: z.string().trim().max(200).optional().or(z.literal("")),
  nextAction: z.string().trim().max(500).optional().or(z.literal("")),
});

export const discountPolicySchema = z.object({
  salesMaxDiscountPercent: z.coerce.number().min(0).max(100),
  managerMaxDiscountPercent: z.coerce.number().min(0).max(100),
});

export const publicProposalAcceptanceSchema = z.object({
  token: z.string().trim().min(16),
  action: z.enum(["accept", "reject"]),
  name: z.string().trim().min(2, "Your name is required").max(160),
  email: z.string().trim().email("Enter a valid email").max(200),
  rejectionReason: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const aiProposalContentSchema = z.object({
  executiveSummary: z.string().default(""),
  understandingRequirements: z.string().default(""),
  currentChallenges: z.string().default(""),
  proposedSolution: z.string().default(""),
  scopeOfWork: z.string().default(""),
  deliverables: z.array(z.string()).default([]),
  implementationApproach: z.string().default(""),
  timelineMilestones: z.array(z.string()).default([]),
  assumptionsAndExclusions: z.array(z.string()).default([]),
  clientResponsibilities: z.array(z.string()).default([]),
  expectedOutcomes: z.array(z.string()).default([]),
  nextSteps: z.array(z.string()).default([]),
  missingInformationToConfirm: z.array(z.string()).default([]),
});

export const aiDealIntelligenceSchema = z.object({
  dealHealth: z.enum(["strong", "healthy", "at_risk", "stalled"]),
  estimatedWinProbability: z.number().min(0).max(100),
  mainRisks: z.array(z.string()).default([]),
  buyingSignals: z.array(z.string()).default([]),
  missingInformation: z.array(z.string()).default([]),
  recommendedNextAction: z.string().default(""),
  suggestedClosingStrategy: z.string().default(""),
  reasoning: z.string().default(""),
});

export const aiNegotiationStrategySchema = z.object({
  suggestedStrategy: z.string().default(""),
  recommendedResponse: z.string().default(""),
  clarifyingQuestion: z.string().default(""),
  valueJustification: z.string().default(""),
  alternativePackageIdea: z.string().default(""),
  nextAction: z.string().default(""),
});
