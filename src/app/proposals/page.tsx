import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { getKnowledgeAIConfigStatus } from "@/lib/knowledge/ai-provider";
import { ProposalBuilderWorkspace } from "@/features/deals/proposal-builder";
import type { DealRow, DiscountApprovalRow, ProposalRow, ServiceOption } from "@/features/deals/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ProposalsPage({
  searchParams,
}: {
  searchParams: Promise<{ dealId?: string }>;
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

  const [dealsRes, proposalsRes, servicesRes, discountRes] = await Promise.all([
    supabase
      .from("deals")
      .select(
        "id, title, prospect_id, primary_contact_id, service_id, pipeline_stage_id, estimated_value, final_agreed_value, currency, probability, expected_close_date, actual_close_date, assigned_to, status, source, competitors, decision_maker_info, budget_info, next_action, loss_reason, loss_competitor, loss_notes, notes, accepted_proposal_id, accepted_proposal_version_id, ai_intelligence, created_at",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false })
      .limit(100),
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
      .from("services")
      .select("id, name, currency, starting_price, one_time_fee, monthly_recurring_fee, annual_recurring_fee, tax_rate_percent")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("name", { ascending: true }),
    supabase
      .from("discount_approvals")
      .select("id, deal_id, proposal_id, requested_discount_percent, required_role, reason, status, created_at")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  return (
    <AppShell>
      <ProposalBuilderWorkspace
        deals={(dealsRes.data ?? []) as DealRow[]}
        proposals={(proposalsRes.data ?? []) as ProposalRow[]}
        services={(servicesRes.data ?? []) as ServiceOption[]}
        discountApprovals={(discountRes.data ?? []) as DiscountApprovalRow[]}
        aiConfigured={getKnowledgeAIConfigStatus().chatConfigured}
        initialDealId={resolved.dealId}
        canApprove={["owner", "admin", "manager"].includes(authorized.membership.role)}
        canEditPolicy={["owner", "admin"].includes(authorized.membership.role)}
      />
    </AppShell>
  );
}
