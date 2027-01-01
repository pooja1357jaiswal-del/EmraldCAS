import { z } from "zod";

export const knowledgeStatusEnum = z.enum([
  "draft",
  "reviewed",
  "approved",
  "archived",
]);

export const knowledgeVisibilityEnum = z.enum([
  "organization",
  "business_unit",
  "private",
]);

export const sourceTypeEnum = z.enum([
  "user_document",
  "internal",
  "external_reference",
  "transcript",
  "case_study",
]);

export const fourCsStageEnum = z.enum([
  "connection",
  "consumption",
  "conversation",
  "conversion",
]);

export const knowledgeDocumentSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(200),
  description: z.string().trim().max(2000).optional().or(z.literal("")),
  category: z.string().trim().min(2, "Select a category").max(120),
  content: z.string().trim().min(1, "Content is required").max(250_000),
  source: z.string().trim().max(500).optional().or(z.literal("")),
  sourceType: sourceTypeEnum.default("internal"),
  authorAttribution: z.string().trim().max(200).optional().or(z.literal("")),
  tags: z.string().trim().max(500).optional().or(z.literal("")),
  visibility: knowledgeVisibilityEnum,
  status: knowledgeStatusEnum,
  isAiGenerated: z.boolean().optional().default(false),
});

export const knowledgeDocumentUpdateSchema = knowledgeDocumentSchema.extend({
  id: z.string().uuid(),
});

export const knowledgeSourceSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(200),
  url: z.string().trim().url("Enter a valid URL").optional().or(z.literal("")),
  sourceType: sourceTypeEnum,
  authorAttribution: z.string().trim().max(200).optional().or(z.literal("")),
  licenseOrAccessNote: z.string().trim().max(1500).optional().or(z.literal("")),
  summary: z.string().trim().max(5000).optional().or(z.literal("")),
  isAiSummary: z.boolean().optional().default(false),
  tags: z.string().trim().max(500).optional().or(z.literal("")),
  status: knowledgeStatusEnum.default("approved"),
});

export const salesPlaybookSchema = z.object({
  title: z.string().trim().min(2, "Title is required").max(200),
  fourCsStage: fourCsStageEnum.default("connection"),
  category: z.string().trim().max(120).optional().or(z.literal("")),
  visibility: z.enum(["organization", "business_unit"]).default("business_unit"),
  objective: z.string().trim().max(2000).optional().or(z.literal("")),
  targetAudience: z.string().trim().max(2000).optional().or(z.literal("")),
  whenToUse: z.string().trim().max(2000).optional().or(z.literal("")),
  steps: z.string().trim().max(10_000).optional().or(z.literal("")),
  exampleScripts: z.string().trim().max(15_000).optional().or(z.literal("")),
  commonMistakes: z.string().trim().max(5000).optional().or(z.literal("")),
  successCriteria: z.string().trim().max(5000).optional().or(z.literal("")),
  sourceReferences: z.string().trim().max(5000).optional().or(z.literal("")),
  tags: z.string().trim().max(500).optional().or(z.literal("")),
  status: knowledgeStatusEnum,
});

export const objectionSchema = z.object({
  category: z.string().trim().min(2).max(100).default("general"),
  objection: z.string().trim().min(2, "Objection text is required").max(300),
  underlyingConcern: z.string().trim().max(1500).optional().or(z.literal("")),
  recommendedResponse: z.string().trim().max(5000).optional().or(z.literal("")),
  followUpQuestion: z.string().trim().max(1000).optional().or(z.literal("")),
  supportingFramework: z.string().trim().max(1000).optional().or(z.literal("")),
  relevantServiceId: z.string().uuid().optional().or(z.literal("")),
  sourceReference: z.string().trim().max(1000).optional().or(z.literal("")),
  tags: z.string().trim().max(500).optional().or(z.literal("")),
  status: knowledgeStatusEnum,
});

export const salesTemplateSchema = z.object({
  title: z.string().trim().min(2, "Template title is required").max(200),
  channel: z.enum(["whatsapp", "email", "linkedin", "call", "meeting", "sms"]),
  fourCsStage: fourCsStageEnum.optional().or(z.literal("")),
  category: z.string().trim().max(120).optional().or(z.literal("")),
  templateText: z.string().trim().min(5, "Template text is required").max(20_000),
  variables: z.string().trim().max(1000).optional().or(z.literal("")),
  sourceReference: z.string().trim().max(1000).optional().or(z.literal("")),
  tags: z.string().trim().max(500).optional().or(z.literal("")),
  status: knowledgeStatusEnum,
});

export const knowledgeSettingsSchema = z.object({
  embeddingModel: z.string().trim().min(2).max(150),
  embeddingDimensions: z.coerce.number().int().min(64).max(3072),
  chunkSize: z.coerce.number().int().min(200).max(4000),
  chunkOverlap: z.coerce.number().int().min(0).max(2000),
  maxRetrievalChunks: z.coerce.number().int().min(1).max(25),
  similarityThreshold: z.coerce.number().min(0).max(1),
  maxFileSizeMb: z.coerce.number().int().min(1).max(50),
});

export const assistantRequestSchema = z.object({
  question: z.string().trim().min(3, "Enter a question of at least 3 characters").max(3000),
  prospectId: z.string().uuid().optional().or(z.literal("")),
  conversationId: z.string().uuid().optional().or(z.literal("")),
});

export const structuredAssistantOutputSchema = z.object({
  summaryAnswer: z.string().min(1),
  factsFromCrm: z.array(z.string()).default([]),
  evidenceFromResearch: z.array(z.string()).default([]),
  approvedInternalKnowledge: z.array(z.string()).default([]),
  aiGeneratedSuggestions: z.array(z.string()).default([]),
  recommendedScriptOrMessage: z.string().nullable().default(null),
  followUpQuestions: z.array(z.string()).default([]),
  insufficientKnowledge: z.boolean().default(false),
  knowledgeGaps: z.array(z.string()).default([]),
  citedSourceIds: z.array(z.string()).default([]),
});

export type StructuredAssistantOutput = z.infer<
  typeof structuredAssistantOutputSchema
>;

export function splitLines(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function splitCommaTags(raw: string | undefined): string[] {
  if (!raw) return [];
  return [...new Set(raw.split(",").map((tag) => tag.trim()).filter(Boolean))];
}

export function extractTemplateVariables(templateText: string): string[] {
  const matches = templateText.matchAll(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g);
  return [...new Set(Array.from(matches, (m) => m[1]))];
}
