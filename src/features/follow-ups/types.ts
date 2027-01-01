import type { OutreachChannel, VoiceScript } from "@/lib/outreach/types";

export type FollowUpTaskRow = {
  id: string;
  prospect_id: string;
  contact_id: string | null;
  assigned_salesperson: string | null;
  campaign_id: string | null;
  sequence_id: string | null;
  enrollment_id: string | null;
  related_message_id: string | null;
  outreach_message_id: string | null;
  title: string;
  description: string | null;
  objective: string | null;
  channel: OutreachChannel;
  approach: string;
  scheduled_at: string;
  timezone: string;
  priority: "low" | "medium" | "high" | "urgent";
  status: string;
  approval_status: string;
  generated_subject: string | null;
  generated_draft: string | null;
  voice_script: VoiceScript | null;
  internal_notes: string | null;
  outcome: string | null;
  meeting_booked: boolean;
  retry_count: number;
  max_retries: number;
  failure_reason: string | null;
  completed_at: string | null;
  created_at: string;
};

export type FollowUpSequenceStepRow = {
  id: string;
  sequence_id: string;
  step_order: number;
  day_offset: number;
  delay_hours: number;
  title: string;
  objective: string | null;
  channel: OutreachChannel;
  approach: string;
  requires_approval: boolean;
};

export type FollowUpSequenceRow = {
  id: string;
  name: string;
  description: string | null;
  target_audience: string | null;
  channel: string;
  approval_policy: string;
  respect_business_days: boolean;
  timezone: string;
  is_active: boolean;
  steps: FollowUpSequenceStepRow[];
};

export type FollowUpEnrollmentRow = {
  id: string;
  sequence_id: string;
  prospect_id: string;
  assigned_salesperson: string | null;
  status: string;
  current_step_order: number;
  enrolled_at: string;
  stop_reason: string | null;
};

export type FollowUpLogRow = {
  id: string;
  task_id: string;
  action: string;
  status: string;
  worker_id: string | null;
  error_message: string | null;
  executed_at: string;
};

export type FollowUpNotificationRow = {
  id: string;
  notification_type: string;
  title: string;
  body: string | null;
  severity: string;
  is_read: boolean;
  prospect_id: string | null;
  task_id: string | null;
  created_at: string;
};

export type FollowUpHolidayRow = {
  id: string;
  holiday_date: string;
  name: string;
};

export type FollowUpProspectOption = {
  id: string;
  business_name: string;
  industry: string | null;
  lead_score: number;
  qualification_status: string;
  assigned_to: string | null;
};

export type FollowUpContactOption = {
  id: string;
  prospect_id: string;
  full_name: string;
  designation: string | null;
};

export type FollowUpCampaignOption = {
  id: string;
  name: string;
};

export type FollowUpMessageItem = {
  id: string;
  prospect_id: string;
  channel: OutreachChannel;
  direction: string;
  status: string;
  subject: string | null;
  body: string;
  reply_text: string | null;
  reply_summary: string | null;
  reply_classification: string | null;
  reply_classified_by: string | null;
  replied_at: string | null;
  sent_at: string | null;
  created_at: string;
};

export type FollowUpWorkspaceProps = {
  initialSection?: string;
  initialProspectId?: string;
  activeBusinessUnit: { id: string; name: string; slug: string };
  unavailable: boolean;
  canApprove: boolean;
  aiConfigured: boolean;
  cronConfigured: boolean;
  metrics: {
    dueToday: number | null;
    overdue: number | null;
    upcoming: number | null;
    pendingApproval: number | null;
    completed: number | null;
    failed: number | null;
    awaitingResponse: number | null;
    interestedAction: number | null;
    completionRatePct: number | null;
    meetingsGenerated: number | null;
  };
  tasks: FollowUpTaskRow[];
  sequences: FollowUpSequenceRow[];
  enrollments: FollowUpEnrollmentRow[];
  logs: FollowUpLogRow[];
  notifications: FollowUpNotificationRow[];
  holidays: FollowUpHolidayRow[];
  prospects: FollowUpProspectOption[];
  contacts: FollowUpContactOption[];
  campaigns: FollowUpCampaignOption[];
  messages: FollowUpMessageItem[];
  members: Array<{ user_id: string; role: string }>;
};
