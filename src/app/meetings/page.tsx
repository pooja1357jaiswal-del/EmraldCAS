import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { getKnowledgeAIConfigStatus } from "@/lib/knowledge/ai-provider";
import { listCalendarProviderStatuses } from "@/lib/meetings/calendar-providers";
import { MeetingsWorkspace } from "@/features/meetings/meetings-workspace";
import type {
  ActionItemRow,
  AgendaItemRow,
  AgendaTemplateRow,
  AvailabilityRuleRow,
  BookingLinkRow,
  BookingRequestRow,
  MeetingContactOption,
  MeetingNoteRow,
  MeetingProspectOption,
  MeetingRow,
} from "@/features/meetings/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function MeetingsPage({
  searchParams,
}: {
  searchParams: Promise<{ prospectId?: string; tab?: string }>;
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
    meetingsRes,
    notesRes,
    availabilityRes,
    bookingLinksRes,
    bookingRequestsRes,
    agendaTemplatesRes,
    agendaItemsRes,
    actionItemsRes,
    prospectsRes,
    contactsRes,
    membersRes,
  ] = await Promise.all([
    supabase
      .from("meetings")
      .select(
        "id, title, prospect_id, contact_id, assigned_salesperson, deal_id, meeting_type, description, objective, start_at, end_at, timezone, location_or_url, meeting_provider, status, priority, outcome, next_action, reschedule_count, ai_briefing, ai_summary, created_at",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("start_at", { ascending: true })
      .limit(200),
    supabase
      .from("meeting_notes")
      .select(
        "meeting_id, discussion_summary, prospect_requirements, business_challenges, budget_info, timeline, decision_maker_details, objections, questions, solutions_discussed, commercial_expectations, commitments_made, next_steps, responsible_person, follow_up_date, private_internal_notes, transcript_text, recording_consent_confirmed",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId),
    supabase
      .from("meeting_availability")
      .select(
        "id, user_id, rule_type, day_of_week, specific_date, start_time, end_time, blocked_start_at, blocked_end_at, timezone, label",
      )
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false }),
    supabase
      .from("meeting_booking_links")
      .select(
        "id, slug, title, description, meeting_type, duration_minutes, buffer_before_minutes, buffer_after_minutes, min_notice_hours, max_advance_days, max_meetings_per_day, timezone, work_start_time, work_end_time, is_active",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false }),
    supabase
      .from("meeting_booking_requests")
      .select(
        "id, booking_link_id, prospect_name, business_name, email, phone, meeting_type, description, requested_start_at, requested_end_at, timezone, status, meeting_id",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("meeting_agenda_templates")
      .select("id, name, meeting_type, items")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false }),
    supabase
      .from("meeting_agenda_items")
      .select("id, meeting_id, sort_order, title, description, duration_minutes")
      .eq("organization_id", orgId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("meeting_action_items")
      .select(
        "id, meeting_id, action_type, title, description, status, linked_outreach_message_id, linked_follow_up_id",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false }),
    supabase
      .from("prospects")
      .select("id, business_name, industry, lead_score")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .eq("is_archived", false)
      .order("business_name", { ascending: true })
      .limit(200),
    supabase
      .from("contacts")
      .select("id, prospect_id, full_name, email, phone")
      .eq("organization_id", orgId)
      .limit(300),
    supabase
      .from("organization_members")
      .select("user_id, role")
      .eq("organization_id", orgId),
  ]);

  const aiStatus = getKnowledgeAIConfigStatus();
  const calendarProviders = listCalendarProviderStatuses();

  return (
    <AppShell>
      <MeetingsWorkspace
        businessUnitName={context.activeUnit.name}
        meetings={(meetingsRes.data ?? []) as MeetingRow[]}
        notes={(notesRes.data ?? []) as MeetingNoteRow[]}
        availabilityRules={(availabilityRes.data ?? []) as AvailabilityRuleRow[]}
        bookingLinks={(bookingLinksRes.data ?? []) as BookingLinkRow[]}
        bookingRequests={(bookingRequestsRes.data ?? []) as BookingRequestRow[]}
        agendaTemplates={(agendaTemplatesRes.data ?? []) as AgendaTemplateRow[]}
        agendaItems={(agendaItemsRes.data ?? []) as AgendaItemRow[]}
        actionItems={(actionItemsRes.data ?? []) as ActionItemRow[]}
        prospects={(prospectsRes.data ?? []) as MeetingProspectOption[]}
        contacts={(contactsRes.data ?? []) as MeetingContactOption[]}
        members={
          (membersRes.data ?? []) as Array<{ user_id: string; role: string }>
        }
        aiConfigured={aiStatus.chatConfigured}
        calendarProviders={calendarProviders}
        initialProspectId={resolved.prospectId}
        initialTab={resolved.tab}
        canManageReminders={["owner", "admin", "manager"].includes(
          authorized.membership.role,
        )}
      />
    </AppShell>
  );
}
