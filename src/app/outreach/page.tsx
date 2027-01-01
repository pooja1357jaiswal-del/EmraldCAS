import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { getKnowledgeAIConfigStatus } from "@/lib/knowledge/ai-provider";
import { loadOutreachComplianceSettings } from "@/lib/outreach/compliance-service";
import { listAllChannelProviderStatuses } from "@/lib/outreach/providers/registry";
import { OutreachWorkspace } from "@/features/outreach/outreach-workspace";
import type {
  CommunicationPrefRow,
  OutreachCampaignRow,
  OutreachContactRow,
  OutreachEventRow,
  OutreachMessageRow,
  OutreachProspectRow,
  OutreachTemplateOption,
} from "@/features/outreach/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function OutreachPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string; prospectId?: string }>;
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
    campaignsRes,
    messagesRes,
    eventsRes,
    prospectsRes,
    contactsRes,
    templatesRes,
    prefsRes,
    membersRes,
    complianceSettings,
  ] = await Promise.all([
    supabase
      .from("outreach_campaigns")
      .select(
        "id, name, target_audience, channel, objective, template_id, assigned_owner, min_lead_score, start_date, end_date, status, created_at",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("outreach_messages")
      .select(
        "id, campaign_id, prospect_id, contact_id, template_id, parent_message_id, channel, direction, status, subject, body, voice_script, tone, cta, variant_label, personalization_context, approved_by, approved_at, rejected_by, rejected_at, rejection_reason, scheduled_at, provider, provider_message_id, provider_status, error_message, sent_at, delivered_at, replied_at, failed_at, next_follow_up_at, follow_up_count, conversation_status, assigned_salesperson, last_outcome, created_at, updated_at",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false })
      .limit(150),
    supabase
      .from("outreach_events")
      .select("id, message_id, prospect_id, event_type, provider, occurred_at, payload")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("occurred_at", { ascending: false })
      .limit(80),
    supabase
      .from("prospects")
      .select(
        "id, business_name, industry, email, phone, linkedin_url, instagram_url, country, lead_score, qualification_status, assigned_to",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .is("archived_at", null)
      .order("lead_score", { ascending: false })
      .limit(150),
    supabase
      .from("contacts")
      .select("id, prospect_id, full_name, designation, email, phone, linkedin_url, is_primary")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .limit(200),
    supabase
      .from("sales_templates")
      .select("id, title, channel, template_text, status")
      .eq("organization_id", orgId)
      .or(`business_unit_id.is.null,business_unit_id.eq.${buId}`)
      .order("updated_at", { ascending: false })
      .limit(60),
    supabase
      .from("communication_preferences")
      .select(
        "id, prospect_id, contact_id, channel, consent_status, lawful_basis, consent_source, opted_out, suppressed, suppression_reason, country_code, trai_dnd_checked, dpdp_notice_provided",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .limit(200),
    supabase
      .from("organization_members")
      .select("user_id, role")
      .eq("organization_id", orgId)
      .eq("status", "active"),
    loadOutreachComplianceSettings(supabase, orgId),
  ]);

  const unavailable = [
    campaignsRes.error,
    messagesRes.error,
    eventsRes.error,
    prefsRes.error,
  ].some(Boolean);

  const messages = (messagesRes.data ?? []) as OutreachMessageRow[];
  const aiStatus = getKnowledgeAIConfigStatus();

  return (
    <AppShell>
      <OutreachWorkspace
        initialSection={resolved.section}
        initialProspectId={resolved.prospectId}
        activeBusinessUnit={{
          id: context.activeUnit.id,
          name: context.activeUnit.name,
          slug: context.activeUnit.slug,
        }}
        businessUnits={context.units.map((u) => ({
          id: u.id,
          name: u.name,
          slug: u.slug,
        }))}
        unavailable={unavailable}
        canApprove={["owner", "admin", "manager"].includes(
          authorized.membership.role,
        )}
        canSend={["owner", "admin", "manager", "sales"].includes(
          authorized.membership.role,
        )}
        aiConfigured={aiStatus.chatConfigured}
        providers={listAllChannelProviderStatuses()}
        complianceSettings={complianceSettings}
        metrics={{
          drafts: unavailable
            ? null
            : messages.filter((m) => m.status === "draft").length,
          pendingApproval: unavailable
            ? null
            : messages.filter((m) => m.status === "pending_approval").length,
          approved: unavailable
            ? null
            : messages.filter((m) => m.status === "approved").length,
          sent: unavailable
            ? null
            : messages.filter((m) =>
                ["sent", "delivered"].includes(m.status),
              ).length,
          failed: unavailable
            ? null
            : messages.filter((m) => m.status === "failed").length,
          replied: unavailable
            ? null
            : messages.filter((m) => Boolean(m.replied_at)).length,
        }}
        campaigns={(campaignsRes.data ?? []) as OutreachCampaignRow[]}
        messages={messages}
        events={(eventsRes.data ?? []) as OutreachEventRow[]}
        prospects={(prospectsRes.data ?? []) as OutreachProspectRow[]}
        contacts={(contactsRes.data ?? []) as OutreachContactRow[]}
        templates={(templatesRes.data ?? []) as OutreachTemplateOption[]}
        preferences={(prefsRes.data ?? []) as CommunicationPrefRow[]}
        members={membersRes.data ?? []}
      />
    </AppShell>
  );
}
