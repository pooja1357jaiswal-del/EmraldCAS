import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { getKnowledgeAIConfigStatus } from "@/lib/knowledge/ai-provider";
import { DealsWorkspace } from "@/features/deals/deals-workspace";
import type {
  DealNoteRow,
  DealRow,
  DealStageHistoryRow,
  NegotiationRow,
  PipelineStageRow,
  ProposalRow,
  ServiceOption,
} from "@/features/deals/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function DealsPage({
  searchParams,
}: {
  searchParams: Promise<{ prospectId?: string }>;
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

  const [stagesRes, dealsRes, historyRes, notesRes, negsRes, proposalsRes, prospectsRes, servicesRes, membersRes] =
    await Promise.all([
      supabase
        .from("pipeline_stages")
        .select("id, name, slug, position, is_closed, outcome_type")
        .eq("organization_id", orgId)
        .eq("business_unit_id", buId)
        .order("position", { ascending: true }),
      supabase
        .from("deals")
        .select(
          "id, title, prospect_id, primary_contact_id, service_id, pipeline_stage_id, estimated_value, final_agreed_value, currency, probability, expected_close_date, actual_close_date, assigned_to, status, source, competitors, decision_maker_info, budget_info, next_action, loss_reason, loss_competitor, loss_notes, notes, accepted_proposal_id, accepted_proposal_version_id, ai_intelligence, created_at",
        )
        .eq("organization_id", orgId)
        .eq("business_unit_id", buId)
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("deal_stage_history")
        .select("id, deal_id, from_stage_id, to_stage_id, note, changed_at")
        .eq("organization_id", orgId)
        .eq("business_unit_id", buId)
        .order("changed_at", { ascending: false })
        .limit(200),
      supabase
        .from("deal_notes")
        .select("id, deal_id, body, created_at")
        .eq("organization_id", orgId)
        .eq("business_unit_id", buId)
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("negotiation_records")
        .select(
          "id, deal_id, proposal_id, topic, prospect_objection, original_amount, requested_price, proposed_discount_percent, revised_amount, currency, commercial_concern, negotiation_notes, salesperson_response, outcome, next_action, created_at",
        )
        .eq("organization_id", orgId)
        .eq("business_unit_id", buId)
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("proposals")
        .select(
          "id, deal_id, prospect_id, title, currency, status, current_version_number, one_time_total, monthly_recurring_total, annual_recurring_total, discount_total, tax_total, grand_total, valid_until, payment_terms, terms_and_conditions, content, is_ai_draft, accepted_at, accepted_by_name, rejected_at, rejection_reason, created_at",
        )
        .eq("organization_id", orgId)
        .eq("business_unit_id", buId)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("prospects")
        .select("id, business_name")
        .eq("organization_id", orgId)
        .eq("business_unit_id", buId)
        .order("business_name", { ascending: true })
        .limit(300),
      supabase
        .from("services")
        .select("id, name, currency, starting_price, one_time_fee, monthly_recurring_fee, annual_recurring_fee, tax_rate_percent")
        .eq("organization_id", orgId)
        .eq("business_unit_id", buId)
        .order("name", { ascending: true }),
      supabase
        .from("organization_members")
        .select("user_id, role")
        .eq("organization_id", orgId),
    ]);

  return (
    <AppShell>
      <DealsWorkspace
        businessUnitName={context.activeUnit.name}
        stages={(stagesRes.data ?? []) as PipelineStageRow[]}
        deals={(dealsRes.data ?? []) as DealRow[]}
        history={(historyRes.data ?? []) as DealStageHistoryRow[]}
        notes={(notesRes.data ?? []) as DealNoteRow[]}
        negotiations={(negsRes.data ?? []) as NegotiationRow[]}
        proposals={(proposalsRes.data ?? []) as ProposalRow[]}
        prospects={(prospectsRes.data ?? []) as Array<{ id: string; business_name: string }>}
        services={(servicesRes.data ?? []) as ServiceOption[]}
        members={(membersRes.data ?? []) as Array<{ user_id: string; role: string }>}
        aiConfigured={getKnowledgeAIConfigStatus().chatConfigured}
        initialProspectId={resolved.prospectId}
        canManageStages={["owner", "admin", "manager"].includes(authorized.membership.role)}
      />
    </AppShell>
  );
}
