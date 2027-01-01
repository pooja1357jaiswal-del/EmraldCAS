import type { ComplianceSettings } from "@/lib/outreach/compliance-service";
import type {
  ChannelProviderStatus,
  OutreachChannel,
  OutreachMessageStatus,
  VoiceScript,
} from "@/lib/outreach/types";

export type OutreachProspectRow = {
  id: string;
  business_name: string;
  industry: string | null;
  email: string | null;
  phone: string | null;
  linkedin_url: string | null;
  instagram_url: string | null;
  country: string | null;
  lead_score: number;
  qualification_status: string;
  assigned_to: string | null;
};

export type OutreachContactRow = {
  id: string;
  prospect_id: string;
  full_name: string;
  designation: string | null;
  email: string | null;
  phone: string | null;
  linkedin_url: string | null;
  is_primary: boolean;
};

export type OutreachCampaignRow = {
  id: string;
  name: string;
  target_audience: string | null;
  channel: OutreachChannel;
  objective: string | null;
  template_id: string | null;
  assigned_owner: string | null;
  min_lead_score: number;
  start_date: string | null;
  end_date: string | null;
  status: string;
  created_at: string;
};

export type OutreachMessageRow = {
  id: string;
  campaign_id: string | null;
  prospect_id: string;
  contact_id: string | null;
  template_id: string | null;
  parent_message_id: string | null;
  channel: OutreachChannel;
  direction: string;
  status: OutreachMessageStatus;
  subject: string | null;
  body: string;
  voice_script: VoiceScript | null;
  tone: string;
  cta: string | null;
  variant_label: string;
  personalization_context: Record<string, unknown>;
  approved_by: string | null;
  approved_at: string | null;
  rejected_by: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
  scheduled_at: string | null;
  provider: string | null;
  provider_message_id: string | null;
  provider_status: string | null;
  error_message: string | null;
  sent_at: string | null;
  delivered_at: string | null;
  replied_at: string | null;
  failed_at: string | null;
  next_follow_up_at: string | null;
  follow_up_count: number;
  conversation_status: string;
  assigned_salesperson: string | null;
  last_outcome: string | null;
  created_at: string;
  updated_at: string;
};

export type OutreachEventRow = {
  id: string;
  message_id: string | null;
  prospect_id: string | null;
  event_type: string;
  provider: string | null;
  occurred_at: string;
  payload: Record<string, unknown>;
};

export type OutreachTemplateOption = {
  id: string;
  title: string;
  channel: string;
  template_text: string;
  status: string;
};

export type CommunicationPrefRow = {
  id: string;
  prospect_id: string;
  contact_id: string | null;
  channel: string;
  consent_status: string;
  lawful_basis: string;
  consent_source: string | null;
  opted_out: boolean;
  suppressed: boolean;
  suppression_reason: string | null;
  country_code: string;
  trai_dnd_checked: boolean;
  dpdp_notice_provided: boolean;
};

export type MemberOption = {
  user_id: string;
  role: string;
};

export type BusinessUnitOption = {
  id: string;
  name: string;
  slug: string;
};

export type OutreachWorkspaceProps = {
  initialSection?: string;
  initialProspectId?: string;
  activeBusinessUnit: BusinessUnitOption;
  businessUnits: BusinessUnitOption[];
  unavailable: boolean;
  canApprove: boolean;
  canSend: boolean;
  aiConfigured: boolean;
  providers: ChannelProviderStatus[];
  complianceSettings: ComplianceSettings;
  metrics: {
    drafts: number | null;
    pendingApproval: number | null;
    approved: number | null;
    sent: number | null;
    failed: number | null;
    replied: number | null;
  };
  campaigns: OutreachCampaignRow[];
  messages: OutreachMessageRow[];
  events: OutreachEventRow[];
  prospects: OutreachProspectRow[];
  contacts: OutreachContactRow[];
  templates: OutreachTemplateOption[];
  preferences: CommunicationPrefRow[];
  members: MemberOption[];
};
