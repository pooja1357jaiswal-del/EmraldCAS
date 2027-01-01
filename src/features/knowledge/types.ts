import type { KnowledgeAIConfigStatus } from "@/lib/knowledge/ai-provider";
import type { FourCsStage } from "@/lib/knowledge/constants";

export type KnowledgeDocumentRow = {
  id: string;
  business_unit_id: string | null;
  title: string;
  description: string | null;
  category: string;
  content: string;
  source: string | null;
  source_type: string | null;
  author_attribution: string | null;
  tags: string[];
  visibility: "organization" | "business_unit" | "private";
  status: "draft" | "reviewed" | "approved" | "archived";
  is_ai_generated: boolean | null;
  file_name: string | null;
  mime_type: string | null;
  file_size_bytes: number | null;
  chunk_count: number | null;
  processing_status: string | null;
  created_at: string;
  updated_at: string;
};

export type KnowledgeSourceRow = {
  id: string;
  business_unit_id: string | null;
  title: string;
  url: string | null;
  source_type: string;
  author_attribution: string | null;
  license_or_access_note: string | null;
  summary: string | null;
  is_ai_summary: boolean | null;
  tags: string[];
  status: string;
  created_at: string;
};

export type SalesPlaybookRow = {
  id: string;
  business_unit_id: string | null;
  title: string;
  four_cs_stage: FourCsStage;
  category: string | null;
  visibility: string;
  objective: string | null;
  target_audience: string | null;
  when_to_use: string | null;
  steps: string[];
  example_scripts: string[];
  common_mistakes: string[];
  success_criteria: string[];
  source_references: string[];
  tags: string[];
  status: "draft" | "reviewed" | "approved" | "archived";
  updated_at: string;
};

export type ObjectionRow = {
  id: string;
  business_unit_id: string | null;
  category: string;
  objection: string;
  underlying_concern: string | null;
  recommended_response: string | null;
  follow_up_question: string | null;
  supporting_framework: string | null;
  relevant_service_id: string | null;
  source_reference: string | null;
  tags: string[];
  status: "draft" | "reviewed" | "approved" | "archived";
  updated_at: string;
};

export type SalesTemplateRow = {
  id: string;
  business_unit_id: string | null;
  title: string;
  channel: "whatsapp" | "email" | "linkedin" | "call" | "meeting" | "sms";
  four_cs_stage: string | null;
  category: string | null;
  template_text: string;
  variables: string[];
  source_reference: string | null;
  tags: string[];
  status: "draft" | "reviewed" | "approved" | "archived";
  updated_at: string;
};

export type KnowledgeJobRow = {
  id: string;
  document_id: string;
  status: string;
  stage: string | null;
  progress: number;
  retry_count: number;
  max_retries: number | null;
  chunks_created: number | null;
  embedding_provider: string | null;
  embedding_model: string | null;
  embedding_tokens: number | null;
  estimated_cost_usd: number | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
};

export type KnowledgeSettingsRow = {
  embedding_model: string;
  embedding_dimensions: number;
  chunk_size: number;
  chunk_overlap: number;
  max_retrieval_chunks: number;
  similarity_threshold: number;
  max_file_size_mb: number;
};

export type ProspectOption = {
  id: string;
  business_name: string;
  industry: string | null;
  qualification_status: string;
};

export type ServiceOption = {
  id: string;
  name: string;
  category: string | null;
};

export type ConversationSummary = {
  id: string;
  title: string | null;
  prospect_id: string | null;
  updated_at: string;
};

export type KnowledgeWorkspaceProps = {
  initialSection?: string;
  initialProspectId?: string;
  activeBusinessUnit: {
    id: string;
    name: string;
    slug: string;
    industry: string | null;
  };
  businessUnitFocusTopics: string[];
  unavailable: boolean;
  canApprove: boolean;
  aiStatus: KnowledgeAIConfigStatus;
  metrics: {
    documents: number | null;
    approvedDocuments: number | null;
    chunks: number | null;
    sources: number | null;
    playbooks: number | null;
    objections: number | null;
    templates: number | null;
    jobs: number | null;
    failedJobs: number | null;
    totalTokensUsed: number;
    estimatedCostUsd: number;
  };
  documents: KnowledgeDocumentRow[];
  sources: KnowledgeSourceRow[];
  playbooks: SalesPlaybookRow[];
  objections: ObjectionRow[];
  templates: SalesTemplateRow[];
  jobs: KnowledgeJobRow[];
  prospects: ProspectOption[];
  services: ServiceOption[];
  conversations: ConversationSummary[];
  settings: KnowledgeSettingsRow;
};
