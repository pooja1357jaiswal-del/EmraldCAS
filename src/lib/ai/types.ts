export const AUTONOMY_LEVELS = [
  {
    level: 1,
    name: "Assist",
    description: "AI answers questions and provides suggestions only.",
  },
  {
    level: 2,
    name: "Prepare",
    description: "AI creates drafts, research summaries, and task proposals.",
  },
  {
    level: 3,
    name: "Recommend",
    description: "AI recommends prioritized next best actions.",
  },
  {
    level: 4,
    name: "Execute with approval",
    description: "AI prepares actions; authorized users approve before execution.",
  },
  {
    level: 5,
    name: "Controlled automation",
    description: "Policy-compliant low-risk workflows run within strict configured limits.",
  },
] as const;

export const ALLOWLISTED_AI_ACTIONS = [
  "create_crm_note",
  "create_follow_up_task",
  "create_outreach_draft",
  "create_meeting_draft",
  "update_prospect_qualification",
] as const;

export type AllowlistedAiAction = (typeof ALLOWLISTED_AI_ACTIONS)[number];

export const AI_FEATURES = [
  "chat",
  "prospect_intelligence",
  "outreach_draft",
  "objection_handling",
  "next_best_action",
  "sales_strategy",
] as const;

export type AiFeature = (typeof AI_FEATURES)[number];

export const COMMON_OBJECTIONS = [
  "Too expensive",
  "Not interested",
  "Already have a provider",
  "Need more time",
  "Send details",
  "No budget",
  "Not the right time",
  "Need to consult management",
  "Don't trust AI",
  "Already getting enough leads",
] as const;
