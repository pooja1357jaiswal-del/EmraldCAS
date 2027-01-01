export const MEETING_TYPES = [
  { value: "discovery", label: "Discovery call" },
  { value: "product_demo", label: "Product demonstration" },
  { value: "strategy_consultation", label: "Strategy consultation" },
  { value: "proposal_discussion", label: "Proposal discussion" },
  { value: "negotiation", label: "Negotiation" },
  { value: "closing", label: "Closing meeting" },
  { value: "onboarding", label: "Client onboarding" },
  { value: "other", label: "Other" },
] as const;

export const MEETING_STATUSES = [
  "requested",
  "proposed",
  "pending_confirmation",
  "confirmed",
  "rescheduled",
  "in_progress",
  "completed",
  "cancelled",
  "no_show",
] as const;

export const MEETING_OUTCOMES = [
  { value: "qualified_opportunity", label: "Qualified opportunity" },
  { value: "proposal_requested", label: "Proposal requested" },
  { value: "demo_requested", label: "Demo requested" },
  { value: "further_discussion_required", label: "Further discussion required" },
  { value: "follow_up_required", label: "Follow-up required" },
  { value: "not_interested", label: "Not interested" },
  { value: "not_qualified", label: "Not qualified" },
  { value: "deal_won", label: "Deal won" },
  { value: "deal_lost", label: "Deal lost" },
] as const;

export const MEETING_PROVIDERS = [
  { value: "internal", label: "Internal calendar" },
  { value: "google_meet", label: "Google Meet" },
  { value: "google_calendar", label: "Google Calendar" },
  { value: "outlook_calendar", label: "Microsoft Outlook Calendar" },
  { value: "teams", label: "Microsoft Teams" },
  { value: "zoom", label: "Zoom" },
  { value: "phone", label: "Phone call" },
  { value: "in_person", label: "In person" },
] as const;

export const DEFAULT_REMINDER_INTERVALS = [1440, 60, 15] as const; // 24h, 1h, 15m

export const STARTER_AGENDA_TEMPLATES: Array<{
  name: string;
  meetingType: string;
  items: Array<{ title: string; description: string; durationMinutes: number }>;
}> = [
  {
    name: "Sales Discovery Call Agenda (30 min)",
    meetingType: "discovery",
    items: [
      { title: "Introduction and rapport", description: "Confirm time, agenda, and attendees.", durationMinutes: 3 },
      { title: "Understand the business", description: "Current enquiries, sales process, and tools.", durationMinutes: 6 },
      { title: "Understand current challenges", description: "Identify response bottlenecks and manual steps.", durationMinutes: 6 },
      { title: "Explore goals and desired outcomes", description: "Target growth, speed, and operational clarity.", durationMinutes: 5 },
      { title: "Discuss relevant solutions", description: "Connect verified challenges to applicable service scope.", durationMinutes: 5 },
      { title: "Address questions and objections", description: "Clarify concerns transparently without pressure.", durationMinutes: 3 },
      { title: "Discuss next steps", description: "Agree on follow-up date, owner, and decision timeline.", durationMinutes: 2 },
    ],
  },
  {
    name: "Product / AI Agent Demonstration (45 min)",
    meetingType: "product_demo",
    items: [
      { title: "Recap discovery priorities", description: "Align demo on confirmed business objectives.", durationMinutes: 5 },
      { title: "Core workflow walkthrough", description: "Show relevant automation / CRM / calling scenario.", durationMinutes: 20 },
      { title: "Integration & implementation overview", description: "Explain rollout steps, timelines, and fallback controls.", durationMinutes: 10 },
      { title: "Q&A and objection handling", description: "Address technical, security, or pricing questions.", durationMinutes: 7 },
      { title: "Confirm next steps", description: "Define proposal or stakeholder review step.", durationMinutes: 3 },
    ],
  },
];
