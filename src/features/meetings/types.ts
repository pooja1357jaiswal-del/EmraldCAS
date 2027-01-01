export type MeetingRow = {
  id: string;
  title: string;
  prospect_id: string | null;
  contact_id: string | null;
  assigned_salesperson: string | null;
  deal_id: string | null;
  meeting_type: string;
  description: string | null;
  objective: string | null;
  start_at: string;
  end_at: string;
  timezone: string;
  location_or_url: string | null;
  meeting_provider: string;
  status: string;
  priority: string;
  outcome: string | null;
  next_action: string | null;
  reschedule_count: number;
  ai_briefing: Record<string, unknown> | null;
  ai_summary: Record<string, unknown> | null;
  created_at: string;
};

export type MeetingNoteRow = {
  meeting_id: string;
  discussion_summary: string | null;
  prospect_requirements: string | null;
  business_challenges: string | null;
  budget_info: string | null;
  timeline: string | null;
  decision_maker_details: string | null;
  objections: string | null;
  questions: string | null;
  solutions_discussed: string | null;
  commercial_expectations: string | null;
  commitments_made: string | null;
  next_steps: string | null;
  responsible_person: string | null;
  follow_up_date: string | null;
  private_internal_notes: string | null;
  transcript_text: string | null;
  recording_consent_confirmed: boolean;
};

export type AvailabilityRuleRow = {
  id: string;
  user_id: string;
  rule_type: string;
  day_of_week: number | null;
  specific_date: string | null;
  start_time: string | null;
  end_time: string | null;
  blocked_start_at: string | null;
  blocked_end_at: string | null;
  timezone: string;
  label: string | null;
};

export type BookingLinkRow = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  meeting_type: string;
  duration_minutes: number;
  buffer_before_minutes: number;
  buffer_after_minutes: number;
  min_notice_hours: number;
  max_advance_days: number;
  max_meetings_per_day: number;
  timezone: string;
  work_start_time: string;
  work_end_time: string;
  is_active: boolean;
};

export type BookingRequestRow = {
  id: string;
  booking_link_id: string;
  prospect_name: string;
  business_name: string;
  email: string;
  phone: string | null;
  meeting_type: string;
  description: string | null;
  requested_start_at: string;
  requested_end_at: string;
  timezone: string;
  status: string;
  meeting_id: string | null;
};

export type AgendaTemplateRow = {
  id: string;
  name: string;
  meeting_type: string;
  items: Array<{ title: string; description?: string; durationMinutes?: number }>;
};

export type AgendaItemRow = {
  id: string;
  meeting_id: string;
  sort_order: number;
  title: string;
  description: string | null;
  duration_minutes: number;
};

export type ActionItemRow = {
  id: string;
  meeting_id: string;
  action_type: string;
  title: string;
  description: string | null;
  status: string;
  linked_outreach_message_id: string | null;
  linked_follow_up_id: string | null;
};

export type MeetingProspectOption = {
  id: string;
  business_name: string;
  industry: string | null;
  lead_score: number;
};

export type MeetingContactOption = {
  id: string;
  prospect_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
};
