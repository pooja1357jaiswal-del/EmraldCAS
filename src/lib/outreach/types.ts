export type OutreachChannel =
  | "whatsapp"
  | "email"
  | "linkedin"
  | "instagram"
  | "voice";

export type OutreachMessageStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "rejected"
  | "scheduled"
  | "sending"
  | "sent"
  | "delivered"
  | "failed"
  | "cancelled";

export type OutreachConversationStatus =
  | "draft"
  | "awaiting_approval"
  | "ready_to_send"
  | "sent"
  | "delivered"
  | "replied"
  | "follow_up_needed"
  | "opted_out"
  | "closed";

export type OutreachEventType =
  | "created"
  | "edited"
  | "submitted_for_approval"
  | "approved"
  | "rejected"
  | "approval_invalidated"
  | "scheduled"
  | "sending"
  | "sent"
  | "delivered"
  | "bounced"
  | "failed"
  | "replied"
  | "opted_out"
  | "cancelled";

export type VoiceScript = {
  openingScript: string;
  reasonForCalling: string;
  discoveryQuestions: string[];
  qualificationQuestions: string[];
  objectionResponses: Array<{ objection: string; response: string }>;
  meetingRequest: string;
};

export type ProviderConnectionStatus =
  | "not_configured"
  | "configured"
  | "verified"
  | "error"
  | "disabled";

export type ChannelProviderCapabilities = {
  canSendAutomated: boolean;
  supportsWebhooks: boolean;
  supportsDeliveryReceipts: boolean;
  supportsInboundReplies: boolean;
  manualCopyFallback: boolean;
  notes: string;
};

export type ChannelProviderStatus = {
  channel: OutreachChannel;
  providerName: string;
  displayName: string;
  configured: boolean;
  connectionStatus: ProviderConnectionStatus;
  capabilities: ChannelProviderCapabilities;
  senderIdentity: string | null;
  webhookEndpoint: string;
  missingEnvVars: string[];
};
