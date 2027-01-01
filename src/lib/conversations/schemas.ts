import { z } from "zod";
import { outreachChannelEnum } from "../outreach/schemas";
import {
  CONVERSATION_INTENTS,
  CONVERSATION_OBJECTION_CATEGORIES,
  CONVERSATION_SENTIMENTS,
  CONVERSATION_STATUSES,
  CONVERSATION_URGENCIES,
  LEAD_TEMPERATURES,
  NEXT_BEST_ACTIONS,
  RESPONSE_STYLES,
  SUMMARY_TYPES,
} from "./types";

const objectionCategoryValues = CONVERSATION_OBJECTION_CATEGORIES.map(
  (c) => c.value,
) as [
  (typeof CONVERSATION_OBJECTION_CATEGORIES)[number]["value"],
  ...(typeof CONVERSATION_OBJECTION_CATEGORIES)[number]["value"][],
];

const responseStyleValues = RESPONSE_STYLES.map((s) => s.value) as [
  (typeof RESPONSE_STYLES)[number]["value"],
  ...(typeof RESPONSE_STYLES)[number]["value"][],
];

export const intentEnum = z.enum(CONVERSATION_INTENTS);
export const sentimentEnum = z.enum(CONVERSATION_SENTIMENTS);
export const temperatureEnum = z.enum(LEAD_TEMPERATURES);
export const urgencyEnum = z.enum(CONVERSATION_URGENCIES);
export const conversationStatusEnum = z.enum(CONVERSATION_STATUSES);
export const objectionCategoryEnum = z.enum(objectionCategoryValues);
export const responseStyleEnum = z.enum(responseStyleValues);
export const nextBestActionEnum = z.enum(NEXT_BEST_ACTIONS);
export const summaryTypeEnum = z.enum(SUMMARY_TYPES);

export const extractedInfoSchema = z.object({
  requirements: z.array(z.string()).default([]),
  budgetInfo: z.string().nullable().default(null),
  timeline: z.string().nullable().default(null),
  decisionMakerStatus: z.string().nullable().default(null),
  existingSolution: z.string().nullable().default(null),
  explicitPainPoints: z.array(z.string()).default([]),
  desiredOutcomes: z.array(z.string()).default([]),
  questionsAsked: z.array(z.string()).default([]),
  objectionsMentioned: z.array(z.string()).default([]),
  nextStepsRequested: z.array(z.string()).default([]),
});

export const detectedObjectionSchema = z.object({
  originalStatement: z.string().min(1),
  category: objectionCategoryEnum,
  underlyingConcernHypothesis: z.string().min(1),
  confidence: z.number().min(0).max(1),
  recommendedStrategy: z.string().min(1),
  suggestedReply: z.string().min(1),
  alternativeReply: z.string().default(""),
  followUpQuestion: z.string().default(""),
  suggestedNextAction: nextBestActionEnum.default("clarify_requirement"),
});

export const nextBestActionSchema = z.object({
  action: nextBestActionEnum,
  reason: z.string().min(1),
  priority: z.enum(["urgent", "high", "normal", "low"]),
  suggestedTiming: z.string().min(1),
  relevantContext: z.string().default(""),
  confidence: z.number().min(0).max(1),
});

export const aiReplyAnalysisOutputSchema = z.object({
  intent: intentEnum,
  sentiment: sentimentEnum,
  leadTemperature: temperatureEnum,
  leadTemperatureReason: z.string().min(1),
  urgency: urgencyEnum,
  extractedInfo: extractedInfoSchema.default({
    requirements: [],
    budgetInfo: null,
    timeline: null,
    decisionMakerStatus: null,
    existingSolution: null,
    explicitPainPoints: [],
    desiredOutcomes: [],
    questionsAsked: [],
    objectionsMentioned: [],
    nextStepsRequested: [],
  }),
  objections: z.array(detectedObjectionSchema).default([]),
  confidence: z.number().min(0).max(1),
  confidenceExplanation: z.string().min(1),
  requiresHumanReview: z.boolean().default(false),
  nextBestAction: nextBestActionSchema,
});

export const aiReplyOptionsOutputSchema = z.object({
  recommendedResponse: z.string().min(1),
  alternativeResponse: z.string().min(1),
  shortResponse: z.string().min(1),
  subject: z.string().nullable().default(null),
  usedKnowledgeTitles: z.array(z.string()).default([]),
  caveats: z.array(z.string()).default([]),
});

export const aiConversationSummaryOutputSchema = z.object({
  prospectRequirements: z.array(z.string()).default([]),
  businessContext: z.string().default(""),
  mainDiscussionPoints: z.array(z.string()).default([]),
  questionsAsked: z.array(z.string()).default([]),
  objectionsRaised: z.array(z.string()).default([]),
  informationProvidedByTeam: z.array(z.string()).default([]),
  prospectInterestLevel: z.string().default("unknown"),
  budgetMentioned: z.string().nullable().default(null),
  timelineMentioned: z.string().nullable().default(null),
  decisionMakerInfo: z.string().nullable().default(null),
  pendingQuestions: z.array(z.string()).default([]),
  agreedNextSteps: z.array(z.string()).default([]),
  recommendedNextAction: z.string().default(""),
  narrative: z.string().min(1),
});

export const createConversationMessageSchema = z.object({
  conversationId: z.string().uuid().optional().or(z.literal("")),
  prospectId: z.string().uuid(),
  contactId: z.string().uuid().optional().or(z.literal("")),
  channel: outreachChannelEnum,
  direction: z.enum(["inbound", "outbound"]),
  content: z.string().trim().min(1, "Message content is required").max(15_000),
  sender: z.string().trim().max(200).optional().or(z.literal("")),
  recipient: z.string().trim().max(200).optional().or(z.literal("")),
  providerMessageId: z.string().trim().max(250).optional().or(z.literal("")),
});

export const analyzeMessageRequestSchema = z.object({
  conversationId: z.string().uuid(),
  messageId: z.string().uuid().optional(),
});

export const generateReplyRequestSchema = z.object({
  conversationId: z.string().uuid(),
  style: responseStyleEnum.default("consultative"),
  mode: z
    .enum(["generate", "regenerate", "shorten", "expand", "change_tone"])
    .default("generate"),
  existingDraft: z.string().trim().max(10_000).optional(),
  customInstructions: z.string().trim().max(1000).optional(),
});

export const summarizeRequestSchema = z.object({
  conversationId: z.string().uuid(),
  summaryType: summaryTypeEnum.default("short"),
});

export const voiceTranscriptRequestSchema = z.object({
  prospectId: z.string().uuid(),
  contactId: z.string().uuid().optional().or(z.literal("")),
  transcript: z.string().trim().min(10, "Transcript text is required").max(50_000),
  recordingConsentConfirmed: z.boolean(),
  durationSeconds: z.coerce.number().int().min(0).max(36_000).optional(),
  providerCallId: z.string().trim().max(200).optional(),
  speakers: z
    .array(
      z.object({
        speaker: z.string(),
        timestamp: z.string().optional(),
        text: z.string(),
      }),
    )
    .optional(),
});

export const humanCorrectionSchema = z.object({
  conversationId: z.string().uuid(),
  analysisId: z.string().uuid().optional().or(z.literal("")),
  correctedIntent: intentEnum.optional().or(z.literal("")),
  correctedSentiment: sentimentEnum.optional().or(z.literal("")),
  correctedTemperature: temperatureEnum.optional().or(z.literal("")),
  correctedObjectionCategory: objectionCategoryEnum.optional().or(z.literal("")),
  correctionReason: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const conversationNoteSchema = z.object({
  conversationId: z.string().uuid(),
  note: z.string().trim().min(1, "Note cannot be empty").max(4000),
});

export type AiReplyAnalysisOutput = z.infer<typeof aiReplyAnalysisOutputSchema>;
export type AiReplyOptionsOutput = z.infer<typeof aiReplyOptionsOutputSchema>;
export type AiConversationSummaryOutput = z.infer<
  typeof aiConversationSummaryOutputSchema
>;
