import { z } from "zod";

export const aiResearchReportSchema = z.object({
  executiveSummary: z.string().min(1).max(3000),
  businessProfile: z.record(z.string(), z.unknown()).default({}),
  verifiedFacts: z.array(z.object({
    findingText: z.string().min(1),
    sourceUrl: z.string().url().optional(),
    sourceReference: z.string().optional(),
    evidenceDate: z.string().datetime().optional(),
  })).default([]),
  hypotheses: z.array(z.object({
    findingText: z.string().min(1),
    sourceUrl: z.string().url().optional(),
    sourceReference: z.string().optional(),
    confidence: z.enum(["low", "medium", "high"]),
  })).default([]),
  digitalPresence: z.record(z.string(), z.unknown()).default({}),
  challenges: z.array(z.string()).default([]),
  opportunities: z.array(z.string()).default([]),
  missingInformation: z.array(z.string()).default([]),
  discoveryQuestions: z.array(z.string()).default([]),
  researchConfidence: z.enum(["low", "medium", "high"]),
  salesAngle: z.string().max(3000).optional(),
});

export const researchJobRequestSchema = z.object({
  prospectId: z.string().uuid(),
  refresh: z.boolean().default(false),
});
