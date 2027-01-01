export const DEFAULT_PIPELINE_STAGES: Array<{
  name: string;
  slug: string;
  position: number;
  isClosed: boolean;
  outcomeType: "won" | "lost" | null;
  defaultProbability: number;
}> = [
  { name: "New Opportunity", slug: "new-opportunity", position: 0, isClosed: false, outcomeType: null, defaultProbability: 10 },
  { name: "Qualified", slug: "qualified", position: 1, isClosed: false, outcomeType: null, defaultProbability: 25 },
  { name: "Discovery Completed", slug: "discovery-completed", position: 2, isClosed: false, outcomeType: null, defaultProbability: 40 },
  { name: "Solution Proposed", slug: "solution-proposed", position: 3, isClosed: false, outcomeType: null, defaultProbability: 55 },
  { name: "Proposal Sent", slug: "proposal-sent", position: 4, isClosed: false, outcomeType: null, defaultProbability: 65 },
  { name: "Negotiation", slug: "negotiation", position: 5, isClosed: false, outcomeType: null, defaultProbability: 75 },
  { name: "Decision Pending", slug: "decision-pending", position: 6, isClosed: false, outcomeType: null, defaultProbability: 85 },
  { name: "Closed Won", slug: "closed-won", position: 7, isClosed: true, outcomeType: "won", defaultProbability: 100 },
  { name: "Closed Lost", slug: "closed-lost", position: 8, isClosed: true, outcomeType: "lost", defaultProbability: 0 },
];

export const PROPOSAL_STATUSES = [
  "draft",
  "pending_internal_approval",
  "approved",
  "shared",
  "viewed",
  "accepted",
  "rejected",
  "expired",
  "withdrawn",
] as const;

export const DEAL_LOSS_REASONS = [
  "Price",
  "Competitor selected",
  "No budget",
  "No response",
  "Not the right time",
  "No requirement",
  "Trust or credibility concern",
  "Internal decision",
  "Other",
] as const;

export const SUPPORTED_CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED"] as const;

export const NEGOTIATION_TOPICS = [
  "Price objection",
  "Budget limitation",
  "Scope reduction",
  "Payment terms",
  "Implementation timeline",
  "Competitor comparison",
  "Decision delay",
  "Additional stakeholder objection",
] as const;
