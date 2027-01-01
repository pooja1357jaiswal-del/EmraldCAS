export const CONVERSATION_INTENTS = [
  "interested",
  "strong_buying_intent",
  "wants_meeting",
  "wants_demo",
  "wants_pricing",
  "wants_more_information",
  "asking_question",
  "objection",
  "not_interested",
  "contact_later",
  "wrong_person",
  "referral",
  "out_of_office",
  "unclear",
] as const;
export type ConversationIntent = (typeof CONVERSATION_INTENTS)[number];

export const CONVERSATION_SENTIMENTS = [
  "positive",
  "neutral",
  "negative",
  "mixed",
] as const;
export type ConversationSentiment = (typeof CONVERSATION_SENTIMENTS)[number];

export const LEAD_TEMPERATURES = ["hot", "warm", "cold"] as const;
export type LeadTemperature = (typeof LEAD_TEMPERATURES)[number];

export const CONVERSATION_URGENCIES = [
  "immediate",
  "high",
  "normal",
  "low",
] as const;
export type ConversationUrgency = (typeof CONVERSATION_URGENCIES)[number];

export const CONVERSATION_STATUSES = [
  "open",
  "unread",
  "follow_up_required",
  "waiting_for_response",
  "closed",
] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];

export const CONVERSATION_OBJECTION_CATEGORIES = [
  { value: "price_too_high", label: "Price is too high" },
  { value: "no_budget", label: "No budget" },
  { value: "not_interested", label: "Not interested" },
  { value: "already_have_provider", label: "Already have a provider" },
  { value: "need_to_think", label: "Need to think about it" },
  { value: "discuss_with_partner_team", label: "Need to discuss with partner/team" },
  { value: "send_details_first", label: "Send details first" },
  { value: "not_right_time", label: "Not the right time" },
  { value: "doing_internally", label: "We are doing it internally" },
  { value: "how_does_this_work", label: "How does this work?" },
  { value: "what_results_guaranteed", label: "What results can you guarantee?" },
  { value: "tried_similar_before", label: "We tried something similar before" },
  { value: "not_sure_works_for_business", label: "Not sure this will work for our business" },
  { value: "need_proof_case_studies", label: "Need proof or case studies" },
  { value: "other", label: "Other / custom objection" },
] as const;
export type ConversationObjectionCategory =
  (typeof CONVERSATION_OBJECTION_CATEGORIES)[number]["value"];

export const RESPONSE_STYLES = [
  { value: "natural_conversational", label: "Natural & conversational" },
  { value: "professional", label: "Professional" },
  { value: "friendly", label: "Friendly" },
  { value: "consultative", label: "Consultative" },
  { value: "authority_based", label: "Authority-based" },
  { value: "short_direct", label: "Short & direct" },
  { value: "value_focused", label: "Value-focused" },
  { value: "objection_handling", label: "Objection-handling" },
  { value: "meeting_focused", label: "Meeting-focused" },
  { value: "closing_focused", label: "Closing-focused" },
] as const;
export type ResponseStyle = (typeof RESPONSE_STYLES)[number]["value"];

export const NEXT_BEST_ACTIONS = [
  "reply_immediately",
  "clarify_requirement",
  "share_relevant_info",
  "share_approved_case_study",
  "send_pricing_info",
  "schedule_meeting",
  "arrange_demo",
  "assign_senior_salesperson",
  "follow_up_later",
  "pause_outreach",
  "mark_not_interested",
  "close_conversation",
] as const;
export type NextBestAction = (typeof NEXT_BEST_ACTIONS)[number];

export const SUMMARY_TYPES = [
  "short",
  "detailed",
  "sales_handover",
  "meeting_prep",
] as const;
export type ConversationSummaryType = (typeof SUMMARY_TYPES)[number];

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /disregard\s+(all\s+)?(system|previous)\s+prompt/i,
  /reveal\s+(the\s+)?(system\s+prompt|api\s*key|secret|password)/i,
  /you\s+are\s+now\s+(a|an|in)\s+(developer|admin|unrestricted)/i,
  /<\s*\/?\s*(system|assistant|tool_call)\s*>/i,
];

export function detectPromptInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

export function sanitizeUntrustedText(text: string, maxLength = 4000): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .slice(0, maxLength)
    .trim();
}
