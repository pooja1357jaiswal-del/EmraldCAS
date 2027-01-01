import { z } from "zod";
import { MEETING_STATUSES } from "./types";

export const meetingTypeEnum = z.enum([
  "discovery",
  "product_demo",
  "strategy_consultation",
  "proposal_discussion",
  "negotiation",
  "closing",
  "onboarding",
  "other",
]);

export const meetingStatusEnum = z.enum(MEETING_STATUSES);

export const meetingOutcomeEnum = z.enum([
  "qualified_opportunity",
  "proposal_requested",
  "demo_requested",
  "further_discussion_required",
  "follow_up_required",
  "not_interested",
  "not_qualified",
  "deal_won",
  "deal_lost",
]);

export const meetingProviderEnum = z.enum([
  "internal",
  "google_calendar",
  "outlook_calendar",
  "zoom",
  "google_meet",
  "teams",
  "phone",
  "in_person",
]);

export const createMeetingSchema = z.object({
  meetingId: z.string().uuid().optional().or(z.literal("")),
  title: z.string().trim().min(2, "Meeting title is required").max(200),
  prospectId: z.string().uuid().optional().or(z.literal("")),
  contactId: z.string().uuid().optional().or(z.literal("")),
  assignedSalesperson: z.string().uuid().optional().or(z.literal("")),
  meetingType: meetingTypeEnum.default("discovery"),
  description: z.string().trim().max(3000).optional().or(z.literal("")),
  objective: z.string().trim().max(1000).optional().or(z.literal("")),
  startAt: z.string().trim().min(1, "Start time is required"),
  endAt: z.string().trim().min(1, "End time is required"),
  timezone: z.string().trim().min(2).max(80).default("Asia/Kolkata"),
  locationOrUrl: z.string().trim().max(500).optional().or(z.literal("")),
  meetingProvider: meetingProviderEnum.default("internal"),
  status: meetingStatusEnum.default("confirmed"),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  campaignId: z.string().uuid().optional().or(z.literal("")),
  conversationId: z.string().uuid().optional().or(z.literal("")),
  followUpTaskId: z.string().uuid().optional().or(z.literal("")),
  reminderIntervals: z.array(z.coerce.number().int().min(1).max(10_080)).optional(),
});

export const availabilityRuleSchema = z.object({
  ruleType: z.enum(["weekly", "break", "holiday", "time_off", "blocked_slot"]),
  dayOfWeek: z.coerce.number().int().min(0).max(6).optional(),
  specificDate: z.string().optional().or(z.literal("")),
  startTime: z.string().optional().or(z.literal("")),
  endTime: z.string().optional().or(z.literal("")),
  blockedStartAt: z.string().optional().or(z.literal("")),
  blockedEndAt: z.string().optional().or(z.literal("")),
  timezone: z.string().trim().min(2).max(80).default("Asia/Kolkata"),
  label: z.string().trim().max(160).optional().or(z.literal("")),
});

export const createBookingLinkSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must use lowercase letters, numbers, and hyphens"),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
  meetingType: meetingTypeEnum.default("discovery"),
  durationMinutes: z.coerce.number().int().min(10).max(240).default(30),
  bufferBeforeMinutes: z.coerce.number().int().min(0).max(120).default(10),
  bufferAfterMinutes: z.coerce.number().int().min(0).max(120).default(10),
  minNoticeHours: z.coerce.number().int().min(0).max(168).default(4),
  maxAdvanceDays: z.coerce.number().int().min(1).max(180).default(30),
  maxMeetingsPerDay: z.coerce.number().int().min(1).max(30).default(8),
  timezone: z.string().trim().min(2).max(80).default("Asia/Kolkata"),
  workStartTime: z.string().default("09:30"),
  workEndTime: z.string().default("18:00"),
});

export const publicBookingSubmissionSchema = z.object({
  slug: z.string().trim().min(2),
  startAt: z.string().trim().min(1),
  prospectName: z.string().trim().min(2, "Your name is required").max(160),
  businessName: z.string().trim().min(2, "Business name is required").max(160),
  email: z.string().trim().email("Enter a valid email"),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  meetingType: meetingTypeEnum.default("discovery"),
  description: z.string().trim().max(1500).optional().or(z.literal("")),
  honeypot: z.string().max(0, "Spam check failed").optional().or(z.literal("")),
});

export const meetingNotesSchema = z.object({
  meetingId: z.string().uuid(),
  outcome: meetingOutcomeEnum.optional().or(z.literal("")),
  nextAction: z.string().trim().max(500).optional().or(z.literal("")),
  discussionSummary: z.string().trim().max(5000).optional().or(z.literal("")),
  prospectRequirements: z.string().trim().max(3000).optional().or(z.literal("")),
  businessChallenges: z.string().trim().max(3000).optional().or(z.literal("")),
  budgetInfo: z.string().trim().max(500).optional().or(z.literal("")),
  timeline: z.string().trim().max(500).optional().or(z.literal("")),
  decisionMakerDetails: z.string().trim().max(500).optional().or(z.literal("")),
  objections: z.string().trim().max(3000).optional().or(z.literal("")),
  questions: z.string().trim().max(3000).optional().or(z.literal("")),
  solutionsDiscussed: z.string().trim().max(3000).optional().or(z.literal("")),
  commercialExpectations: z.string().trim().max(1500).optional().or(z.literal("")),
  commitmentsMade: z.string().trim().max(2000).optional().or(z.literal("")),
  nextSteps: z.string().trim().max(2000).optional().or(z.literal("")),
  responsiblePerson: z.string().trim().max(200).optional().or(z.literal("")),
  followUpDate: z.string().optional().or(z.literal("")),
  privateInternalNotes: z.string().trim().max(4000).optional().or(z.literal("")),
  transcriptText: z.string().trim().max(50_000).optional().or(z.literal("")),
  recordingConsentConfirmed: z.boolean().optional().default(false),
});

export const aiMeetingBriefingSchema = z.object({
  prospectOverview: z.string().default(""),
  businessOverview: z.string().default(""),
  knownRequirements: z.array(z.string()).default([]),
  identifiedPainPoints: z.array(z.string()).default([]),
  buyingSignals: z.array(z.string()).default([]),
  previousObjections: z.array(z.string()).default([]),
  potentialOpportunity: z.string().default(""),
  recommendedServices: z.array(z.string()).default([]),
  meetingObjectives: z.array(z.string()).default([]),
  discoveryQuestions: z.array(z.string()).default([]),
  qualificationQuestions: z.array(z.string()).default([]),
  possibleObjections: z.array(z.string()).default([]),
  recommendedObjectionResponses: z.array(z.string()).default([]),
  suggestedAgenda: z.array(z.string()).default([]),
  desiredMeetingOutcome: z.string().default(""),
  recommendedNextSteps: z.array(z.string()).default([]),
  verifiedFactsUsed: z.array(z.string()).default([]),
  aiHypotheses: z.array(z.string()).default([]),
});

export const aiMeetingSummarySchema = z.object({
  executiveSummary: z.string().min(1),
  mainDiscussionPoints: z.array(z.string()).default([]),
  requirements: z.array(z.string()).default([]),
  painPoints: z.array(z.string()).default([]),
  questionsAsked: z.array(z.string()).default([]),
  objections: z.array(z.string()).default([]),
  decisions: z.array(z.string()).default([]),
  commitments: z.array(z.string()).default([]),
  openQuestions: z.array(z.string()).default([]),
  actionItems: z
    .array(
      z.object({
        title: z.string(),
        owner: z.string().default("Salesperson"),
        deadline: z.string().nullable().default(null),
      }),
    )
    .default([]),
  recommendedNextSteps: z.array(z.string()).default([]),
});
