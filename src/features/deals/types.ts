export type PipelineStageRow = {
  id: string;
  name: string;
  slug: string;
  position: number;
  is_closed: boolean;
  outcome_type: string | null;
};

export type DealRow = {
  id: string;
  title: string;
  prospect_id: string;
  primary_contact_id: string | null;
  service_id: string | null;
  pipeline_stage_id: string;
  estimated_value: number | null;
  final_agreed_value: number | null;
  currency: string;
  probability: number;
  expected_close_date: string | null;
  actual_close_date: string | null;
  assigned_to: string | null;
  status: string;
  source: string | null;
  competitors: string | null;
  decision_maker_info: string | null;
  budget_info: string | null;
  next_action: string | null;
  loss_reason: string | null;
  loss_competitor: string | null;
  loss_notes: string | null;
  notes: string | null;
  accepted_proposal_id: string | null;
  accepted_proposal_version_id: string | null;
  ai_intelligence: Record<string, unknown> | null;
  created_at: string;
};

export type DealStageHistoryRow = {
  id: string;
  deal_id: string;
  from_stage_id: string | null;
  to_stage_id: string;
  note: string | null;
  changed_at: string;
};

export type DealNoteRow = {
  id: string;
  deal_id: string;
  body: string;
  created_at: string;
};

export type NegotiationRow = {
  id: string;
  deal_id: string;
  proposal_id: string | null;
  topic: string;
  prospect_objection: string | null;
  original_amount: number | null;
  requested_price: number | null;
  proposed_discount_percent: number | null;
  revised_amount: number | null;
  currency: string;
  commercial_concern: string | null;
  negotiation_notes: string | null;
  salesperson_response: string | null;
  outcome: string | null;
  next_action: string | null;
  created_at: string;
};

export type ProposalRow = {
  id: string;
  deal_id: string;
  prospect_id: string;
  title: string;
  currency: string;
  status: string;
  current_version_number: number;
  one_time_total: number;
  monthly_recurring_total: number;
  annual_recurring_total: number;
  discount_total: number;
  tax_total: number;
  grand_total: number;
  valid_until: string | null;
  payment_terms: string | null;
  terms_and_conditions: string | null;
  content: Record<string, unknown>;
  is_ai_draft: boolean;
  accepted_at: string | null;
  accepted_by_name: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
  created_at: string;
};

export type DiscountApprovalRow = {
  id: string;
  deal_id: string;
  proposal_id: string | null;
  requested_discount_percent: number;
  required_role: string;
  reason: string | null;
  status: string;
  created_at: string;
};

export type ServiceOption = {
  id: string;
  name: string;
  currency: string;
  starting_price: number | null;
  one_time_fee: number | null;
  monthly_recurring_fee: number | null;
  annual_recurring_fee: number | null;
  tax_rate_percent: number | null;
};
