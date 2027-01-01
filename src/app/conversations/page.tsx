import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { getKnowledgeAIConfigStatus } from "@/lib/knowledge/ai-provider";
import { listAllChannelProviderStatuses } from "@/lib/outreach/providers/registry";
import { ConversationInbox } from "@/features/conversations/conversation-inbox";
import type {
  ConversationAnalysisRow,
  ConversationMessageRow,
  ConversationNoteRow,
  ConversationObjectionRow,
  ConversationProspectRow,
  ConversationRow,
  ConversationSummaryRow,
} from "@/features/conversations/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ConversationsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; prospectId?: string }>;
}) {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) redirect("/business-units");

  const resolved = await searchParams;
  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;
  const supabase = await createSupabaseServerClient();

  const [
    conversationsRes,
    messagesRes,
    analysesRes,
    objectionsRes,
    notesRes,
    summariesRes,
    prospectsRes,
    contactsRes,
    researchRes,
    followUpsRes,
    membersRes,
    dealsCountRes,
  ] = await Promise.all([
    supabase
      .from("conversations")
      .select(
        "id, prospect_id, contact_id, assigned_salesperson, deal_id, channel, status, intent, sentiment, lead_temperature, urgency, priority, unread_count, has_open_objection, meeting_requested, requires_human_review, last_message_at, last_inbound_at, last_outbound_at, ai_summary, next_recommended_action, next_action_reason, next_action_priority, next_action_timing, next_action_confidence, created_at",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("last_message_at", { ascending: false })
      .limit(100),
    supabase
      .from("conversation_messages")
      .select(
        "id, conversation_id, direction, content, channel, sender, recipient, provider_message_id, provider_status, sent_or_received_at, message_classification, ai_analysis_status, transcript_metadata",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("sent_or_received_at", { ascending: true })
      .limit(400),
    supabase
      .from("conversation_ai_analysis")
      .select(
        "id, conversation_id, message_id, intent, sentiment, lead_temperature, lead_temperature_reason, urgency, extracted_info, confidence, confidence_explanation, requires_human_review, next_best_action, prompt_injection_flagged, created_at",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false })
      .limit(150),
    supabase
      .from("conversation_objections")
      .select(
        "id, conversation_id, prospect_id, original_statement, objection_category, underlying_concern_hypothesis, confidence, recommended_strategy, suggested_reply, alternative_reply, follow_up_question, suggested_next_action, status, created_at",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false })
      .limit(150),
    supabase
      .from("conversation_notes")
      .select("id, conversation_id, author_id, note, created_at")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false })
      .limit(150),
    supabase
      .from("conversation_summaries")
      .select("id, conversation_id, summary_type, version, content, created_at")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("prospects")
      .select(
        "id, business_name, industry, email, phone, lead_score, qualification_status, next_follow_up_at",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .is("archived_at", null)
      .order("lead_score", { ascending: false })
      .limit(150),
    supabase
      .from("contacts")
      .select("id, prospect_id, full_name, designation")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .limit(200),
    supabase
      .from("prospect_research_reports")
      .select("prospect_id, executive_summary, sales_angle")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("research_timestamp", { ascending: false })
      .limit(100),
    supabase
      .from("follow_up_tasks")
      .select("id, prospect_id, title, status, scheduled_at")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("scheduled_at", { ascending: true })
      .limit(100),
    supabase
      .from("organization_members")
      .select("user_id, role")
      .eq("organization_id", orgId)
      .eq("status", "active"),
    supabase
      .from("deals")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId),
  ]);

  const unavailable = [
    conversationsRes.error,
    messagesRes.error,
    objectionsRes.error,
  ].some(Boolean);

  const aiStatus = getKnowledgeAIConfigStatus();

  return (
    <AppShell>
      <ConversationInbox
        initialView={resolved.view}
        initialProspectId={resolved.prospectId}
        activeBusinessUnit={{
          id: context.activeUnit.id,
          name: context.activeUnit.name,
          slug: context.activeUnit.slug,
        }}
        unavailable={unavailable}
        aiConfigured={aiStatus.chatConfigured}
        channelStatuses={listAllChannelProviderStatuses().map((p) => ({
          channel: p.channel,
          configured: p.configured,
          providerName: p.providerName,
        }))}
        conversations={(conversationsRes.data ?? []) as ConversationRow[]}
        messages={(messagesRes.data ?? []) as ConversationMessageRow[]}
        analyses={(analysesRes.data ?? []) as ConversationAnalysisRow[]}
        objections={(objectionsRes.data ?? []) as ConversationObjectionRow[]}
        notes={(notesRes.data ?? []) as ConversationNoteRow[]}
        summaries={(summariesRes.data ?? []) as ConversationSummaryRow[]}
        prospects={(prospectsRes.data ?? []) as ConversationProspectRow[]}
        contacts={contactsRes.data ?? []}
        researchReports={researchRes.data ?? []}
        followUps={followUpsRes.data ?? []}
        members={membersRes.data ?? []}
        dealsCount={dealsCountRes.count ?? 0}
      />
    </AppShell>
  );
}
