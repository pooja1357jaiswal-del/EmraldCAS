import type { OutreachChannel, VoiceScript } from "../outreach/types";

export type FollowUpTaskStatus =
  | "pending"
  | "due"
  | "overdue"
  | "draft"
  | "pending_approval"
  | "approved"
  | "scheduled"
  | "sending"
  | "completed"
  | "failed"
  | "cancelled"
  | "paused";

export type FollowUpApprovalStatus =
  | "not_required"
  | "draft"
  | "pending_approval"
  | "approved"
  | "rejected";

export type FollowUpPriority = "low" | "medium" | "high" | "urgent";

export type FollowUpApproach =
  | "friendly"
  | "professional"
  | "consultative"
  | "value_focused"
  | "problem_focused"
  | "case_study_focused"
  | "meeting_focused"
  | "objection_handling"
  | "final_polite";

export type ReplyClassification =
  | "interested"
  | "meeting_requested"
  | "wants_pricing"
  | "needs_more_info"
  | "objection"
  | "not_interested"
  | "contact_later"
  | "wrong_contact"
  | "out_of_office"
  | "unclear";

export const FOLLOW_UP_APPROACHES: Array<{
  value: FollowUpApproach;
  label: string;
}> = [
  { value: "friendly", label: "Friendly" },
  { value: "professional", label: "Professional" },
  { value: "consultative", label: "Consultative" },
  { value: "value_focused", label: "Value-focused" },
  { value: "problem_focused", label: "Problem-focused" },
  { value: "case_study_focused", label: "Case-study-focused" },
  { value: "meeting_focused", label: "Meeting-focused" },
  { value: "objection_handling", label: "Objection-handling" },
  { value: "final_polite", label: "Final polite follow-up" },
];

export const REPLY_CLASSIFICATIONS: Array<{
  value: ReplyClassification;
  label: string;
}> = [
  { value: "interested", label: "Interested" },
  { value: "meeting_requested", label: "Meeting requested" },
  { value: "wants_pricing", label: "Wants pricing" },
  { value: "needs_more_info", label: "Needs more information" },
  { value: "objection", label: "Objection" },
  { value: "not_interested", label: "Not interested" },
  { value: "contact_later", label: "Contact later" },
  { value: "wrong_contact", label: "Wrong contact" },
  { value: "out_of_office", label: "Out of office" },
  { value: "unclear", label: "Unclear" },
];

export interface StarterSequenceStepTemplate {
  stepOrder: number;
  dayOffset: number;
  title: string;
  objective: string;
  channel: OutreachChannel;
  approach: FollowUpApproach;
  aiInstructions: string;
}

export interface StarterSequenceTemplate {
  name: string;
  targetAudience: string;
  description: string;
  channel: OutreachChannel | "multi";
  steps: StarterSequenceStepTemplate[];
}

export function getStarterSequencesForBusinessUnit(
  unitNameOrSlug: string,
): StarterSequenceTemplate[] {
  const norm = unitNameOrSlug.toLowerCase();

  if (norm.includes("solar")) {
    return [
      {
        name: "SolarConnect — Solar EPC Owner 10-Day Cadence",
        targetAudience: "Solar company owners & solar sales managers",
        description:
          "Multi-touch follow-up sequence focused on speed-to-lead, AI outbound qualification, and appointment booking.",
        channel: "multi",
        steps: [
          {
            stepOrder: 1,
            dayOffset: 0,
            title: "Day 0 — Initial outreach",
            objective: "Open conversation around inbound solar lead response",
            channel: "whatsapp",
            approach: "friendly",
            aiInstructions: "Keep brief, reference verified company city/services.",
          },
          {
            stepOrder: 2,
            dayOffset: 1,
            title: "Day 1 — Light check-in",
            objective: "Surface how missed/after-hours solar enquiries are handled",
            channel: "whatsapp",
            approach: "consultative",
            aiInstructions: "One polite question; zero fabricated stats.",
          },
          {
            stepOrder: 3,
            dayOffset: 3,
            title: "Day 3 — Value-focused breakdown",
            objective: "Explain how AI voice qualification pre-qualifies roof & bill size",
            channel: "email",
            approach: "value_focused",
            aiInstructions: "Use only approved SolarConnect knowledge.",
          },
          {
            stepOrder: 4,
            dayOffset: 5,
            title: "Day 5 — Workflow resource share",
            objective: "Share relevant solar appointment-setting workflow insight",
            channel: "email",
            approach: "case_study_focused",
            aiInstructions: "Do not invent client names or metrics.",
          },
          {
            stepOrder: 5,
            dayOffset: 7,
            title: "Day 7 — Voice demo offer",
            objective: "Invite to a 10-minute live AI voice agent walkthrough",
            channel: "voice",
            approach: "meeting_focused",
            aiInstructions: "Prepare structured call script with discovery questions.",
          },
          {
            stepOrder: 6,
            dayOffset: 10,
            title: "Day 10 — Final polite close-out",
            objective: "Close the loop respectfully and leave door open",
            channel: "email",
            approach: "final_polite",
            aiInstructions: "No artificial urgency or pressure.",
          },
        ],
      },
    ];
  }

  if (norm.includes("auto") || norm.includes("clinic")) {
    return [
      {
        name: "AutoClinic — Dental & Healthcare Clinic 10-Day Cadence",
        targetAudience: "Dental clinics, general clinics & diagnostic centres",
        description:
          "Respectful follow-up sequence focused on missed patient calls, appointment automation, and clinic CRM.",
        channel: "multi",
        steps: [
          {
            stepOrder: 1,
            dayOffset: 0,
            title: "Day 0 — Initial clinic outreach",
            objective: "Start conversation on missed patient enquiries",
            channel: "whatsapp",
            approach: "friendly",
            aiInstructions: "Keep conversational and clinic-appropriate.",
          },
          {
            stepOrder: 2,
            dayOffset: 1,
            title: "Day 1 — Receptionist follow-up",
            objective: "Ask how after-hours appointment requests are captured",
            channel: "whatsapp",
            approach: "problem_focused",
            aiInstructions: "Pose as an open question without claiming unverified issues.",
          },
          {
            stepOrder: 3,
            dayOffset: 3,
            title: "Day 3 — Value-focused workflow overview",
            objective: "Explain automated appointment reminders and missed-call recovery",
            channel: "email",
            approach: "value_focused",
            aiInstructions: "Ground strictly in approved AutoClinic service details.",
          },
          {
            stepOrder: 4,
            dayOffset: 5,
            title: "Day 5 — Clinic workflow brief",
            objective: "Share relevant patient enquiry workflow checklist",
            channel: "email",
            approach: "consultative",
            aiInstructions: "Do not fabricate clinic case study numbers.",
          },
          {
            stepOrder: 5,
            dayOffset: 7,
            title: "Day 7 — Live receptionist walkthrough",
            objective: "Offer a short 10-minute demo for the clinic manager",
            channel: "voice",
            approach: "meeting_focused",
            aiInstructions: "Include clinic-friendly discovery and qualification prompts.",
          },
          {
            stepOrder: 6,
            dayOffset: 10,
            title: "Day 10 — Final polite follow-up",
            objective: "Respectful check-out without pressure",
            channel: "email",
            approach: "final_polite",
            aiInstructions: "Invite reply only if patient booking automation is a priority.",
          },
        ],
      },
    ];
  }

  return [
    {
      name: "Emerald Technologies — B2B Digital & AI Systems 10-Day Cadence",
      targetAudience: "Website development, AI automation, CRM & marketing prospects",
      description:
        "Structured 4Cs-aligned follow-up cadence from initial connection through meeting request.",
      channel: "multi",
      steps: [
        {
          stepOrder: 1,
          dayOffset: 0,
          title: "Day 0 — Initial outreach",
          objective: "Initiate conversation based on verified business context",
          channel: "email",
          approach: "consultative",
          aiInstructions: "Reference verified website or service observation only.",
        },
        {
          stepOrder: 2,
          dayOffset: 1,
          title: "Day 1 — Short WhatsApp nudge",
          objective: "Confirm the initial note reached the right person",
          channel: "whatsapp",
          approach: "friendly",
          aiInstructions: "Short and polite.",
        },
        {
          stepOrder: 3,
          dayOffset: 3,
          title: "Day 3 — Value-focused follow-up",
          objective: "Connect recommended Emerald Technologies service to operational outcome",
          channel: "email",
          approach: "value_focused",
          aiInstructions: "Use approved service catalogue only.",
        },
        {
          stepOrder: 4,
          dayOffset: 5,
          title: "Day 5 — Relevant resource / case insight",
          objective: "Share approved knowledge or architecture insight",
          channel: "linkedin",
          approach: "case_study_focused",
          aiInstructions: "Prepare manual LinkedIn copy; do not invent case studies.",
        },
        {
          stepOrder: 5,
          dayOffset: 7,
          title: "Day 7 — Discovery call ask",
          objective: "Propose a 15-minute scope & workflow discussion",
          channel: "email",
          approach: "meeting_focused",
          aiInstructions: "Simple low-friction calendar CTA.",
        },
        {
          stepOrder: 6,
          dayOffset: 10,
          title: "Day 10 — Final polite follow-up",
          objective: "Close sequence politely",
          channel: "email",
          approach: "final_polite",
          aiInstructions: "Respectful sign-off without fake urgency.",
        },
      ],
    },
  ];
}

export type FollowUpTaskSummary = {
  id: string;
  prospect_id: string;
  title: string;
  channel: OutreachChannel;
  status: FollowUpTaskStatus;
  approval_status: FollowUpApprovalStatus;
  scheduled_at: string;
  priority: FollowUpPriority;
  generated_subject: string | null;
  generated_draft: string | null;
  voice_script: VoiceScript | null;
};
