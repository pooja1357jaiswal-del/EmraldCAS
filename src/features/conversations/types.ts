import type { OutreachChannel } from "@/lib/outreach/types";

export type ConversationRow = {
  id: string;
  prospect_id: string;
  contact_id: string | null;
  assigned_salesperson: string | null;
  deal_id: string | null;
  channel: OutreachChannel;
  status: string;
  intent: string;
  sentiment: string;
  lead_temperature: string;
  urgency: string;
  priority: string;
  unread_count: number;
  has_open_objection: boolean;
  meeting_requested: boolean;
  requires_human_review: boolean;
  last_message_at: string | null;
  last_inbound_at: string | null;
  last_outbound_at: string | null;
  ai_summary: string | null;
  next_recommended_action: string | null;
  next_action_reason: string | null;
  next_action_priority: string | null;
  next_action_timing: string | null;
  next_action_confidence: number | null;
  created_at: string;
};

export type ConversationMessageRow = {
  id: string;
  conversation_id: string;
  direction: "inbound" | "outbound";
  content: string;
  channel: OutreachChannel;
  sender: string | null;
  recipient: string | null;
  provider_message_id: string | null;
  provider_status: string | null;
  sent_or_received_at: string;
  message_classification: string | null;
  ai_analysis_status: string;
  transcript_metadata: Record<string, unknown> | null;
};

export type ConversationAnalysisRow = {
  id: string;
  conversation_id: string;
  message_id: string;
  intent: string;
  sentiment: string;
  lead_temperature: string;
  lead_temperature_reason: string | null;
  urgency: string;
  extracted_info: Record<string, unknown>;
  confidence: number;
  confidence_explanation: string | null;
  requires_human_review: boolean;
  next_best_action: Record<string, unknown>;
  prompt_injection_flagged: boolean;
  created_at: string;
};

export type ConversationObjectionRow = {
  id: string;
  conversation_id: string;
  prospect_id: string;
  original_statement: string;
  objection_category: string;
  underlying_concern_hypothesis: string | null;
  confidence: number;
  recommended_strategy: string | null;
  suggested_reply: string | null;
  alternative_reply: string | null;
  follow_up_question: string | null;
  suggested_next_action: string | null;
  status: string;
  created_at: string;
};

export type ConversationNoteRow = {
  id: string;
  conversation_id: string;
  author_id: string | null;
  note: string;
  created_at: string;
};

export type ConversationProspectRow = {
  id: string;
  business_name: string;
  industry: string | null;
  email: string | null;
  phone: string | null;
  lead_score: number;
  qualification_status: string;
  next_follow_up_at: string | null;
};

export type ConversationSummaryRow = {
  id: string;
  conversation_id: string;
  summary_type: string;
  version: number;
  content: Record<string, unknown>;
  created_at: string;
};

export type ConversationInboxProps = {
  initialView?: string;
  initialProspectId?: string;
  activeBusinessUnit: { id: string; name: string; slug: string };
  unavailable: boolean;
  aiConfigured: boolean;
  channelStatuses: Array<{ channel: string; configured: boolean; providerName: string }>;
  conversations: ConversationRow[];
  messages: ConversationMessageRow[];
  analyses: ConversationAnalysisRow[];
  objections: ConversationObjectionRow[];
  notes: ConversationNoteRow[];
  summaries: ConversationSummaryRow[];
  prospects: ConversationProspectRow[];
  contacts: Array<{ id: string; prospect_id: string; full_name: string; designation: string | null }>;
  researchReports: Array<{ prospect_id: string; executive_summary: string | null; sales_angle: string | null }>;
  followUps: Array<{ id: string; prospect_id: string; title: string; status: string; scheduled_at: string }>;
  members: Array<{ user_id: string; role: string }>;
  dealsCount: number;
};
