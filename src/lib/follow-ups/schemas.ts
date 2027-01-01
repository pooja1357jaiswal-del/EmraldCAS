import { z } from "zod";
import { outreachChannelEnum, voiceScriptSchema } from "../outreach/schemas";

export const followUpPriorityEnum = z.enum(["low", "medium", "high", "urgent"]);

export const followUpApproachEnum = z.enum([
  "friendly",
  "professional",
  "consultative",
  "value_focused",
  "problem_focused",
  "case_study_focused",
  "meeting_focused",
  "objection_handling",
  "final_polite",
]);

export const followUpStatusEnum = z.enum([
  "pending",
  "due",
  "overdue",
  "draft",
  "pending_approval",
  "approved",
  "scheduled",
  "sending",
  "completed",
  "failed",
  "cancelled",
  "paused",
]);

export const replyClassificationEnum = z.enum([
  "interested",
  "meeting_requested",
  "wants_pricing",
  "needs_more_info",
  "objection",
  "not_interested",
  "contact_later",
  "wrong_contact",
  "out_of_office",
  "unclear",
]);

export const createFollowUpTaskSchema = z.object({
  taskId: z.string().uuid().optional().or(z.literal("")),
  prospectId: z.string().uuid("Select a prospect"),
  contactId: z.string().uuid().optional().or(z.literal("")),
  assignedSalesperson: z.string().uuid().optional().or(z.literal("")),
  campaignId: z.string().uuid().optional().or(z.literal("")),
  relatedMessageId: z.string().uuid().optional().or(z.literal("")),
  title: z.string().trim().min(2, "Title is required").max(200),
  description: z.string().trim().max(2000).optional().or(z.literal("")),
  objective: z.string().trim().max(500).optional().or(z.literal("")),
  channel: outreachChannelEnum,
  approach: followUpApproachEnum.default("consultative"),
  scheduledAt: z.string().trim().min(1, "Scheduled date & time is required"),
  timezone: z.string().trim().min(2).max(80).default("Asia/Kolkata"),
  priority: followUpPriorityEnum.default("medium"),
  generatedSubject: z.string().trim().max(300).optional().or(z.literal("")),
  generatedDraft: z.string().trim().max(15_000).optional().or(z.literal("")),
  voiceScript: voiceScriptSchema.optional().nullable(),
  internalNotes: z.string().trim().max(3000).optional().or(z.literal("")),
});

export const sequenceStepInputSchema = z.object({
  stepOrder: z.coerce.number().int().min(1).max(30),
  dayOffset: z.coerce.number().int().min(0).max(365),
  delayHours: z.coerce.number().int().min(0).max(23).default(0),
  title: z.string().trim().min(2).max(200),
  objective: z.string().trim().max(500).optional().or(z.literal("")),
  channel: outreachChannelEnum,
  approach: followUpApproachEnum.default("consultative"),
  templateId: z.string().uuid().optional().or(z.literal("")),
  aiInstructions: z.string().trim().max(1000).optional().or(z.literal("")),
  requiresApproval: z.boolean().default(true),
});

export const createSequenceSchema = z.object({
  name: z.string().trim().min(2, "Sequence name is required").max(200),
  description: z.string().trim().max(1500).optional().or(z.literal("")),
  targetAudience: z.string().trim().max(300).optional().or(z.literal("")),
  channel: z.enum([
    "whatsapp",
    "email",
    "linkedin",
    "instagram",
    "voice",
    "multi",
  ]),
  approvalPolicy: z
    .enum([
      "approve_every_message",
      "approve_each_step",
      "approve_campaign_batch",
    ])
    .default("approve_every_message"),
  respectBusinessDays: z.boolean().default(true),
  timezone: z.string().trim().min(2).max(80).default("Asia/Kolkata"),
  stopOnReply: z.boolean().default(true),
  stopOnOptOut: z.boolean().default(true),
  stopOnConversion: z.boolean().default(true),
  stopOnMeetingBooked: z.boolean().default(true),
  steps: z.array(sequenceStepInputSchema).min(1, "Add at least one step").max(20),
});

export const enrollProspectSchema = z.object({
  sequenceId: z.string().uuid(),
  prospectId: z.string().uuid(),
  contactId: z.string().uuid().optional().or(z.literal("")),
  assignedSalesperson: z.string().uuid().optional().or(z.literal("")),
  startAt: z.string().optional().or(z.literal("")),
});

export const generateFollowUpDraftSchema = z.object({
  taskId: z.string().uuid().optional().or(z.literal("")),
  prospectId: z.string().uuid(),
  contactId: z.string().uuid().optional().or(z.literal("")),
  channel: outreachChannelEnum,
  approach: followUpApproachEnum.default("consultative"),
  objective: z.string().trim().max(500).optional().or(z.literal("")),
  tone: z.string().trim().max(60).default("consultative"),
  mode: z
    .enum(["generate", "regenerate", "shorten", "expand", "change_tone"])
    .default("generate"),
  existingSubject: z.string().trim().max(300).optional(),
  existingDraft: z.string().trim().max(15_000).optional(),
});

export const recordReplySchema = z.object({
  messageId: z.string().uuid().optional().or(z.literal("")),
  prospectId: z.string().uuid(),
  contactId: z.string().uuid().optional().or(z.literal("")),
  channel: outreachChannelEnum,
  replyText: z.string().trim().min(1, "Reply content is required").max(8000),
  classification: replyClassificationEnum.optional(),
  useAiClassification: z.boolean().default(true),
});

export const generatedFollowUpAiSchema = z.object({
  subject: z.string().nullable().default(null),
  body: z.string().min(1),
  voiceScript: voiceScriptSchema.nullable().default(null),
  verifiedContextUsed: z.array(z.string()).default([]),
  aiHypothesesOrSuggestions: z.array(z.string()).default([]),
  evidenceGaps: z.array(z.string()).default([]),
});

export const holidaySchema = z.object({
  holidayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  name: z.string().trim().min(2).max(160),
});
