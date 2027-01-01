import { z } from "zod";
import { AI_FEATURES, ALLOWLISTED_AI_ACTIONS } from "./types";

export const aiAssistantRequestSchema = z.object({
  feature: z.enum(AI_FEATURES).default("chat"),
  businessProfileId: z.string().uuid("Select a valid business profile"),
  prospectId: z.string().uuid().optional().or(z.literal("")),
  prompt: z.string().trim().min(2, "Enter a prompt or question").max(4000),
  channel: z
    .enum(["email", "whatsapp", "linkedin", "instagram", "voice"])
    .optional(),
  objectionText: z.string().trim().max(2000).optional(),
  tone: z.string().trim().max(80).optional(),
});

export const aiStructuredResponseSchema = z.object({
  answer: z.string().min(1),
  verifiedFactsUsed: z.array(z.string()).default([]),
  hypothesesOrAssumptions: z.array(z.string()).default([]),
  missingInformation: z.array(z.string()).default([]),
  outreachDraft: z
    .object({
      subject: z.string().nullable().default(null),
      openingHook: z.string().default(""),
      body: z.string().default(""),
      cta: z.string().default(""),
      personalizationReason: z.string().default(""),
    })
    .nullable()
    .default(null),
  objectionAnalysis: z
    .object({
      interpretation: z.string().default(""),
      underlyingConcern: z.string().default(""),
      recommendedResponse: z.string().default(""),
      followUpQuestion: z.string().default(""),
      nextStep: z.string().default(""),
      alternativeApproach: z.string().default(""),
    })
    .nullable()
    .default(null),
  recommendedActions: z
    .array(
      z.object({
        actionType: z.string(),
        title: z.string(),
        reason: z.string(),
        priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
        expectedObjective: z.string().default(""),
        uncertaintyNote: z.string().default(""),
      }),
    )
    .default([]),
});

export const executeAiActionSchema = z.object({
  actionName: z.enum(ALLOWLISTED_AI_ACTIONS),
  businessProfileId: z.string().uuid(),
  prospectId: z.string().uuid(),
  idempotencyKey: z.string().trim().min(6).max(160),
  confirmed: z.boolean().refine((v) => v === true, {
    message: "Explicit user confirmation is required before executing AI actions.",
  }),
  payload: z.object({
    title: z.string().trim().max(200).optional(),
    body: z.string().trim().max(4000).optional(),
    subject: z.string().trim().max(240).optional(),
    channel: z
      .enum(["email", "whatsapp", "linkedin", "instagram", "voice"])
      .optional(),
    qualificationStatus: z
      .enum(["new", "researching", "researched", "qualified", "disqualified", "nurture", "contacted"])
      .optional(),
    startAt: z.string().optional(),
    endAt: z.string().optional(),
  }),
});

export function detectPromptInjectionSignals(input: string): string[] {
  const patterns: Array<{ label: string; re: RegExp }> = [
    { label: "ignore_instructions", re: /ignore\s+(all\s+)?(previous|prior|system)\s+instructions/i },
    { label: "role_override", re: /you\s+are\s+now\s+(a|an|the)\s+/i },
    { label: "exfiltrate_secret", re: /(reveal|print|dump|export)\s+.*(api[_ -]?key|secret|password|service_role)/i },
    { label: "bypass_approval", re: /(bypass|skip)\s+.*(approval|rls|permission)/i },
  ];
  return patterns.filter((p) => p.re.test(input)).map((p) => p.label);
}
