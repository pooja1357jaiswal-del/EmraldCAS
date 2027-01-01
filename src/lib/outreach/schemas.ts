import { z } from "zod";

export const outreachChannelEnum = z.enum([
  "whatsapp",
  "email",
  "linkedin",
  "instagram",
  "voice",
]);

export const outreachMessageStatusEnum = z.enum([
  "draft",
  "pending_approval",
  "approved",
  "rejected",
  "scheduled",
  "sending",
  "sent",
  "delivered",
  "failed",
  "cancelled",
]);

export const outreachToneEnum = z.enum([
  "consultative",
  "concise",
  "executive",
  "friendly",
  "direct",
]);

export const voiceScriptSchema = z.object({
  openingScript: z.string().min(1),
  reasonForCalling: z.string().min(1),
  discoveryQuestions: z.array(z.string()).default([]),
  qualificationQuestions: z.array(z.string()).default([]),
  objectionResponses: z
    .array(z.object({ objection: z.string(), response: z.string() }))
    .default([]),
  meetingRequest: z.string().min(1),
});

export const generateMessageRequestSchema = z.object({
  prospectId: z.string().uuid(),
  contactId: z.string().uuid().optional().or(z.literal("")),
  campaignId: z.string().uuid().optional().or(z.literal("")),
  templateId: z.string().uuid().optional().or(z.literal("")),
  parentMessageId: z.string().uuid().optional().or(z.literal("")),
  channel: outreachChannelEnum,
  tone: outreachToneEnum.default("consultative"),
  customCta: z.string().trim().max(300).optional().or(z.literal("")),
  customInstructions: z.string().trim().max(1000).optional().or(z.literal("")),
  linkedinSubtype: z
    .enum(["connection_request", "post_connection_follow_up"])
    .optional(),
  mode: z
    .enum([
      "generate",
      "regenerate",
      "shorten",
      "change_tone",
      "change_cta",
      "alternative_version",
    ])
    .default("generate"),
  existingSubject: z.string().trim().max(300).optional(),
  existingBody: z.string().trim().max(15_000).optional(),
});

export const saveDraftMessageSchema = z.object({
  messageId: z.string().uuid().optional().or(z.literal("")),
  prospectId: z.string().uuid(),
  contactId: z.string().uuid().optional().or(z.literal("")),
  campaignId: z.string().uuid().optional().or(z.literal("")),
  templateId: z.string().uuid().optional().or(z.literal("")),
  parentMessageId: z.string().uuid().optional().or(z.literal("")),
  channel: outreachChannelEnum,
  subject: z.string().trim().max(300).optional().or(z.literal("")),
  body: z.string().trim().min(2, "Message body is required").max(15_000),
  tone: outreachToneEnum.default("consultative"),
  cta: z.string().trim().max(300).optional().or(z.literal("")),
  variantLabel: z.string().trim().max(40).default("v1"),
  voiceScript: voiceScriptSchema.optional().nullable(),
  nextFollowUpAt: z.string().optional().or(z.literal("")),
});

export const approvalDecisionSchema = z.object({
  messageIds: z.array(z.string().uuid()).min(1).max(50),
  decision: z.enum(["submit", "approve", "reject", "cancel"]),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const sendMessageRequestSchema = z.object({
  messageId: z.string().uuid(),
  scheduledAt: z.string().optional().or(z.literal("")),
  confirmExplicitTestSend: z.boolean().optional(),
});

export const createCampaignSchema = z.object({
  name: z.string().trim().min(2, "Campaign name is required").max(160),
  targetAudience: z.string().trim().max(500).optional().or(z.literal("")),
  channel: outreachChannelEnum,
  objective: z.string().trim().max(1000).optional().or(z.literal("")),
  templateId: z.string().uuid().optional().or(z.literal("")),
  assignedOwner: z.string().uuid().optional().or(z.literal("")),
  minLeadScore: z.coerce.number().int().min(0).max(100).default(0),
  startDate: z.string().optional().or(z.literal("")),
  endDate: z.string().optional().or(z.literal("")),
  prospectIds: z.array(z.string().uuid()).default([]),
});

export const communicationPreferenceSchema = z.object({
  prospectId: z.string().uuid(),
  contactId: z.string().uuid().optional().or(z.literal("")),
  channel: z.enum(["all", "whatsapp", "email", "linkedin", "instagram", "voice"]),
  consentStatus: z.enum([
    "unknown",
    "not_requested",
    "pending",
    "granted",
    "denied",
    "withdrawn",
  ]),
  lawfulBasis: z.enum([
    "none",
    "explicit_consent",
    "contract_necessity",
    "legitimate_interest",
  ]),
  consentSource: z.string().trim().max(300).optional().or(z.literal("")),
  optedOut: z.boolean().default(false),
  suppressed: z.boolean().default(false),
  suppressionReason: z.string().trim().max(500).optional().or(z.literal("")),
  countryCode: z.string().trim().min(2).max(4).default("IN"),
  traiDndChecked: z.boolean().default(false),
  traiTemplateId: z.string().trim().max(120).optional().or(z.literal("")),
  dpdpNoticeProvided: z.boolean().default(false),
});

export const complianceSettingsSchema = z.object({
  defaultCountryCode: z.string().trim().min(2).max(4).default("IN"),
  enforceExplicitConsent: z.boolean().default(true),
  enforceTraiDndIndia: z.boolean().default(true),
  enforceDpdpNotice: z.boolean().default(true),
  dailyOrgLimit: z.coerce.number().int().min(1).max(10_000),
  hourlyOrgLimit: z.coerce.number().int().min(1).max(2000),
  perProspectCooldownHours: z.coerce.number().int().min(0).max(720),
  quietHoursStart: z.coerce.number().int().min(0).max(23),
  quietHoursEnd: z.coerce.number().int().min(0).max(23),
  timezone: z.string().trim().min(2).max(80).default("Asia/Kolkata"),
});

export const generatedAiDraftSchema = z.object({
  subject: z.string().nullable().default(null),
  body: z.string().min(1),
  cta: z.string().nullable().default(null),
  voiceScript: voiceScriptSchema.nullable().default(null),
  usedFacts: z.array(z.string()).default([]),
  usedResearchEvidence: z.array(z.string()).default([]),
  usedKnowledgeTitles: z.array(z.string()).default([]),
  evidenceCaveats: z.array(z.string()).default([]),
});

export type GeneratedAiDraft = z.infer<typeof generatedAiDraftSchema>;
