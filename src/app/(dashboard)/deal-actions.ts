"use server";

import { revalidatePath } from "next/cache";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import {
  computeProposalTotals,
  requiredDiscountApprovalRole,
} from "@/lib/deals/money";
import {
  closeDealLostSchema,
  closeDealWonSchema,
  createDealSchema,
  createProposalSchema,
  discountPolicySchema,
  negotiationRecordSchema,
} from "@/lib/deals/schemas";
import { generateProposalShareToken } from "@/lib/deals/share-token";
import { DEFAULT_PIPELINE_STAGES } from "@/lib/deals/types";
import { createFollowUpNotification } from "@/lib/follow-ups/notifications-service";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type DealActionState = {
  error?: string;
  success?: string;
  shareUrl?: string;
  proposalId?: string;
};

const WRITE_ROLES: Array<"owner" | "admin" | "manager" | "sales"> = [
  "owner",
  "admin",
  "manager",
  "sales",
];

function formValues(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

export async function seedDefaultPipelineStagesAction(): Promise<DealActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  } catch {
    return { error: "Manager or admin permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;
  const supabase = await createSupabaseServerClient();

  let added = 0;
  for (const s of DEFAULT_PIPELINE_STAGES) {
    const { data: existing } = await supabase
      .from("pipeline_stages")
      .select("id")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .eq("slug", s.slug)
      .maybeSingle();
    if (existing) continue;

    const { error } = await supabase.from("pipeline_stages").insert({
      organization_id: orgId,
      business_unit_id: buId,
      name: s.name,
      slug: s.slug,
      position: s.position,
      is_closed: s.isClosed,
      outcome_type: s.outcomeType,
    });
    if (!error) added += 1;
  }

  revalidatePath("/deals");
  return {
    success:
      added > 0
        ? `Initialized ${added} default pipeline stages.`
        : "Default pipeline stages already exist.",
  };
}

export async function saveDealAction(
  _prev: DealActionState,
  formData: FormData,
): Promise<DealActionState> {
  const parsed = createDealSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid deal input." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Select an active business unit first." };

  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;
  const supabase = await createSupabaseServerClient();

  const payload = {
    organization_id: orgId,
    business_unit_id: buId,
    prospect_id: parsed.data.prospectId,
    primary_contact_id: parsed.data.primaryContactId || null,
    service_id: parsed.data.serviceId || null,
    pipeline_stage_id: parsed.data.pipelineStageId,
    title: parsed.data.title,
    estimated_value: parsed.data.estimatedValue,
    currency: parsed.data.currency,
    probability: parsed.data.probability,
    expected_close_date: parsed.data.expectedCloseDate || null,
    assigned_to: parsed.data.assignedTo || authorized.user.id,
    source: parsed.data.source || null,
    competitors: parsed.data.competitors || null,
    decision_maker_info: parsed.data.decisionMakerInfo || null,
    budget_info: parsed.data.budgetInfo || null,
    next_action: parsed.data.nextAction || null,
    notes: parsed.data.notes || null,
  };

  if (parsed.data.dealId) {
    const { error } = await supabase
      .from("deals")
      .update(payload)
      .eq("id", parsed.data.dealId)
      .eq("organization_id", orgId);
    if (error) return { error: error.message };
    revalidatePath("/deals");
    return { success: "Deal updated." };
  }

  const { data: created, error } = await supabase
    .from("deals")
    .insert({ ...payload, status: "open" })
    .select("id")
    .single();

  if (error || !created) return { error: error?.message ?? "Failed to create deal." };

  await supabase.from("deal_stage_history").insert({
    organization_id: orgId,
    business_unit_id: buId,
    deal_id: created.id,
    from_stage_id: null,
    to_stage_id: parsed.data.pipelineStageId,
    changed_by: authorized.user.id,
    note: "Deal created",
  });

  revalidatePath("/deals");
  return { success: "Deal created in pipeline." };
}

export async function moveDealStageAction(
  dealId: string,
  toStageId: string,
  note?: string,
): Promise<DealActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const [dealRes, stageRes] = await Promise.all([
    supabase
      .from("deals")
      .select("id, business_unit_id, pipeline_stage_id, status")
      .eq("id", dealId)
      .eq("organization_id", orgId)
      .maybeSingle(),
    supabase
      .from("pipeline_stages")
      .select("id, name, is_closed, outcome_type")
      .eq("id", toStageId)
      .eq("organization_id", orgId)
      .maybeSingle(),
  ]);

  if (!dealRes.data) return { error: "Deal not found." };
  if (!stageRes.data) return { error: "Target stage not found." };
  if (dealRes.data.pipeline_stage_id === toStageId) return { success: "Already in stage." };

  const updates: Record<string, unknown> = { pipeline_stage_id: toStageId };
  if (stageRes.data.outcome_type === "won") updates.status = "won";
  else if (stageRes.data.outcome_type === "lost") updates.status = "lost";
  else if (dealRes.data.status !== "open") updates.status = "open";

  const { error } = await supabase
    .from("deals")
    .update(updates)
    .eq("id", dealId)
    .eq("organization_id", orgId);

  if (error) return { error: error.message };

  await supabase.from("deal_stage_history").insert({
    organization_id: orgId,
    business_unit_id: dealRes.data.business_unit_id,
    deal_id: dealId,
    from_stage_id: dealRes.data.pipeline_stage_id,
    to_stage_id: toStageId,
    changed_by: authorized.user.id,
    note: note || `Moved to ${stageRes.data.name}`,
  });

  revalidatePath("/deals");
  return { success: `Moved deal to ${stageRes.data.name}.` };
}

export async function closeDealWonAction(
  _prev: DealActionState,
  formData: FormData,
): Promise<DealActionState> {
  const parsed = closeDealWonSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid close-won input." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager", "sales"]);
  } catch {
    return { error: "Permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: deal } = await supabase
    .from("deals")
    .select("id, title, business_unit_id, prospect_id, pipeline_stage_id, assigned_to")
    .eq("id", parsed.data.dealId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!deal) return { error: "Deal not found." };

  const { data: wonStage } = await supabase
    .from("pipeline_stages")
    .select("id")
    .eq("organization_id", orgId)
    .eq("business_unit_id", deal.business_unit_id)
    .eq("outcome_type", "won")
    .limit(1)
    .maybeSingle();

  const closeDate = parsed.data.actualCloseDate || new Date().toISOString().slice(0, 10);

  const { error } = await supabase
    .from("deals")
    .update({
      status: "won",
      final_agreed_value: parsed.data.finalAgreedValue,
      actual_close_date: closeDate,
      probability: 100,
      ...(wonStage ? { pipeline_stage_id: wonStage.id } : {}),
    })
    .eq("id", deal.id)
    .eq("organization_id", orgId);

  if (error) return { error: error.message };

  if (wonStage && wonStage.id !== deal.pipeline_stage_id) {
    await supabase.from("deal_stage_history").insert({
      organization_id: orgId,
      business_unit_id: deal.business_unit_id,
      deal_id: deal.id,
      from_stage_id: deal.pipeline_stage_id,
      to_stage_id: wonStage.id,
      changed_by: authorized.user.id,
      note: "Closed Won",
    });
  }

  // Update prospect lifecycle to converted
  await supabase
    .from("prospects")
    .update({ qualification_status: "converted" })
    .eq("id", deal.prospect_id)
    .eq("organization_id", orgId);

  await supabase.from("activities").insert({
    organization_id: orgId,
    business_unit_id: deal.business_unit_id,
    prospect_id: deal.prospect_id,
    activity_type: "note",
    title: `Deal Closed Won: ${deal.title}`,
    description: `Final agreed value: ${parsed.data.finalAgreedValue}. Ready for onboarding handoff.`,
    outcome: "won",
    performed_by: authorized.user.id,
  });

  await createFollowUpNotification(supabase, {
    organizationId: orgId,
    businessUnitId: deal.business_unit_id,
    recipientUserId: deal.assigned_to,
    prospectId: deal.prospect_id,
    notificationType: "deal_won",
    title: `Deal Won: ${deal.title}`,
    body: `Agreed value ${parsed.data.finalAgreedValue}. Proceed to client onboarding / Step 19 payment setup.`,
    dedupeKey: `deal_won:${deal.id}`,
  });

  revalidatePath("/deals");
  return { success: "Deal marked Closed Won and prospect lifecycle updated." };
}

export async function closeDealLostAction(
  _prev: DealActionState,
  formData: FormData,
): Promise<DealActionState> {
  const parsed = closeDealLostSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Loss reason is required." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager", "sales"]);
  } catch {
    return { error: "Permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: deal } = await supabase
    .from("deals")
    .select("id, title, business_unit_id, prospect_id, pipeline_stage_id, assigned_to")
    .eq("id", parsed.data.dealId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!deal) return { error: "Deal not found." };

  const { data: lostStage } = await supabase
    .from("pipeline_stages")
    .select("id")
    .eq("organization_id", orgId)
    .eq("business_unit_id", deal.business_unit_id)
    .eq("outcome_type", "lost")
    .limit(1)
    .maybeSingle();

  const { error } = await supabase
    .from("deals")
    .update({
      status: "lost",
      loss_reason: parsed.data.lossReason,
      loss_competitor: parsed.data.lossCompetitor || null,
      loss_notes: parsed.data.lossNotes || null,
      actual_close_date: new Date().toISOString().slice(0, 10),
      probability: 0,
      ...(lostStage ? { pipeline_stage_id: lostStage.id } : {}),
    })
    .eq("id", deal.id)
    .eq("organization_id", orgId);

  if (error) return { error: error.message };

  await createFollowUpNotification(supabase, {
    organizationId: orgId,
    businessUnitId: deal.business_unit_id,
    recipientUserId: deal.assigned_to,
    prospectId: deal.prospect_id,
    notificationType: "deal_lost",
    severity: "warning",
    title: `Deal Lost: ${deal.title}`,
    body: `Reason: ${parsed.data.lossReason}`,
    dedupeKey: `deal_lost:${deal.id}:${Date.now()}`,
  });

  revalidatePath("/deals");
  return { success: "Deal marked Closed Lost with recorded reason." };
}

export async function addDealNoteAction(
  dealId: string,
  body: string,
): Promise<DealActionState> {
  if (!body.trim()) return { error: "Note cannot be empty." };
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: deal } = await supabase
    .from("deals")
    .select("business_unit_id")
    .eq("id", dealId)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!deal) return { error: "Deal not found." };

  const { error } = await supabase.from("deal_notes").insert({
    organization_id: orgId,
    business_unit_id: deal.business_unit_id,
    deal_id: dealId,
    body: body.trim(),
    is_internal: true,
    created_by: authorized.user.id,
  });

  if (error) return { error: error.message };
  revalidatePath("/deals");
  return { success: "Note added." };
}

export async function createProposalAction(payloadRaw: unknown): Promise<DealActionState> {
  const parsed = createProposalSchema.safeParse(payloadRaw);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid proposal input." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: deal } = await supabase
    .from("deals")
    .select("id, business_unit_id, prospect_id")
    .eq("id", parsed.data.dealId)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!deal) return { error: "Deal not found." };

  const totals = computeProposalTotals(
    parsed.data.items.map((item) => ({
      billingCycle: item.billingCycle,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discountPercent: item.discountPercent,
      taxRatePercent: item.taxRatePercent,
    })),
  );

  // Check discount approval policy
  const { data: policy } = await supabase
    .from("discount_approval_policies")
    .select("sales_max_discount_percent, manager_max_discount_percent")
    .eq("organization_id", orgId)
    .limit(1)
    .maybeSingle();

  const salesMax = Number(policy?.sales_max_discount_percent ?? 5);
  const managerMax = Number(policy?.manager_max_discount_percent ?? 15);
  const requiredRole = requiredDiscountApprovalRole({
    discountPercent: totals.maxDiscountPercent,
    salesMaxPercent: salesMax,
    managerMaxPercent: managerMax,
  });

  const content = {
    executiveSummary: parsed.data.executiveSummary ?? "",
    scopeOfWork: parsed.data.scopeOfWork ?? "",
  };

  const { data: proposal, error: propErr } = await supabase
    .from("proposals")
    .insert({
      organization_id: orgId,
      business_unit_id: deal.business_unit_id,
      deal_id: deal.id,
      prospect_id: deal.prospect_id,
      title: parsed.data.title,
      currency: parsed.data.currency,
      status: "draft",
      requires_internal_approval: true,
      current_version_number: 1,
      subtotal_one_time: Number(totals.subtotalOneTime),
      subtotal_monthly: Number(totals.subtotalMonthly),
      subtotal_annual: Number(totals.subtotalAnnual),
      discount_total: Number(totals.discountTotal),
      tax_total: Number(totals.taxTotal),
      one_time_total: Number(totals.oneTimeTotal),
      monthly_recurring_total: Number(totals.monthlyRecurringTotal),
      annual_recurring_total: Number(totals.annualRecurringTotal),
      grand_total: Number(totals.grandTotal),
      content,
      payment_terms: parsed.data.paymentTerms || null,
      terms_and_conditions: parsed.data.termsAndConditions || null,
      valid_until: parsed.data.validUntil || null,
      created_by: authorized.user.id,
    })
    .select("id")
    .single();

  if (propErr || !proposal) {
    return { error: propErr?.message ?? "Failed to create proposal." };
  }

  await supabase.from("proposal_items").insert(
    parsed.data.items.map((item, idx) => ({
      organization_id: orgId,
      proposal_id: proposal.id,
      service_id: item.serviceId || null,
      sort_order: idx,
      title: item.title,
      description: item.description || null,
      billing_cycle: item.billingCycle,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      discount_percent: item.discountPercent,
      tax_rate_percent: item.taxRatePercent,
    })),
  );

  // Create immutable v1 snapshot
  await supabase.from("proposal_versions").insert({
    organization_id: orgId,
    proposal_id: proposal.id,
    version_number: 1,
    content_snapshot: content,
    items_snapshot: parsed.data.items,
    totals_snapshot: totals,
    created_by: authorized.user.id,
  });

  if (requiredRole !== "none") {
    await supabase.from("discount_approvals").insert({
      organization_id: orgId,
      business_unit_id: deal.business_unit_id,
      deal_id: deal.id,
      proposal_id: proposal.id,
      requested_discount_percent: totals.maxDiscountPercent,
      required_role: requiredRole,
      reason: `Proposal includes a ${totals.maxDiscountPercent}% discount (exceeds ${salesMax}% limit).`,
      status: "pending",
      requested_by: authorized.user.id,
    });

    await createFollowUpNotification(supabase, {
      organizationId: orgId,
      businessUnitId: deal.business_unit_id,
      notificationType: "discount_approval_required",
      severity: "warning",
      title: `Discount approval needed (${totals.maxDiscountPercent}%): ${parsed.data.title}`,
      body: `Requires ${requiredRole} approval before sharing.`,
      dedupeKey: `disc_req:${proposal.id}`,
    });
  }

  revalidatePath("/deals");
  revalidatePath("/proposals");
  return {
    success:
      requiredRole !== "none"
        ? `Proposal saved as Draft. Discount approval (${requiredRole}) requested.`
        : "Proposal saved as Draft (Version 1 snapshot created).",
    proposalId: proposal.id,
  };
}

export async function approveProposalAction(
  proposalId: string,
  decision: "approved" | "rejected",
  comment?: string,
): Promise<DealActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  } catch {
    return { error: "Manager, admin, or owner permission required to approve proposals." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: proposal } = await supabase
    .from("proposals")
    .select("id, current_version_number")
    .eq("id", proposalId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!proposal) return { error: "Proposal not found." };

  const { data: version } = await supabase
    .from("proposal_versions")
    .select("id")
    .eq("proposal_id", proposalId)
    .eq("version_number", proposal.current_version_number)
    .maybeSingle();

  await supabase
    .from("proposals")
    .update({ status: decision === "approved" ? "approved" : "draft" })
    .eq("id", proposalId)
    .eq("organization_id", orgId);

  await supabase.from("proposal_approvals").insert({
    organization_id: orgId,
    proposal_id: proposalId,
    version_id: version?.id ?? null,
    status: decision,
    decided_by: authorized.user.id,
    comment: comment || null,
    decided_at: new Date().toISOString(),
  });

  await supabase.from("proposal_events").insert({
    organization_id: orgId,
    proposal_id: proposalId,
    event_type: decision === "approved" ? "internal_approved" : "internal_rejected",
    actor_id: authorized.user.id,
    metadata: { comment: comment || null },
  });

  revalidatePath("/proposals");
  revalidatePath("/deals");
  return {
    success:
      decision === "approved"
        ? "Proposal internally approved and ready to share."
        : "Proposal returned to draft.",
  };
}

export async function createProposalShareLinkAction(
  proposalId: string,
  expiresInDays = 14,
): Promise<DealActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: proposal } = await supabase
    .from("proposals")
    .select("id, status, requires_internal_approval, current_version_number")
    .eq("id", proposalId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!proposal) return { error: "Proposal not found." };
  if (
    proposal.requires_internal_approval &&
    !["approved", "shared", "viewed"].includes(proposal.status)
  ) {
    return {
      error: "Internal approval is required before sharing this proposal.",
    };
  }

  const { data: version } = await supabase
    .from("proposal_versions")
    .select("id")
    .eq("proposal_id", proposalId)
    .eq("version_number", proposal.current_version_number)
    .maybeSingle();

  if (!version) return { error: "Proposal version snapshot not found." };

  const { rawToken, tokenHash } = generateProposalShareToken();
  const expiresAt = new Date(Date.now() + expiresInDays * 86_400_000).toISOString();

  const { error } = await supabase.from("proposal_share_links").insert({
    organization_id: orgId,
    proposal_id: proposalId,
    version_id: version.id,
    token_hash: tokenHash,
    expires_at: expiresAt,
    created_by: authorized.user.id,
  });

  if (error) return { error: error.message };

  await supabase
    .from("proposals")
    .update({ status: "shared" })
    .eq("id", proposalId)
    .eq("organization_id", orgId);

  await supabase.from("proposal_events").insert({
    organization_id: orgId,
    proposal_id: proposalId,
    event_type: "shared",
    actor_id: authorized.user.id,
    metadata: { expires_at: expiresAt, version_id: version.id },
  });

  revalidatePath("/proposals");
  revalidatePath("/deals");
  return {
    success: "Secure proposal link generated. Copy it now (raw token is not stored).",
    shareUrl: `/p/${rawToken}`,
  };
}

export async function addNegotiationRecordAction(
  _prev: DealActionState,
  formData: FormData,
): Promise<DealActionState> {
  const parsed = negotiationRecordSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid negotiation entry." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: deal } = await supabase
    .from("deals")
    .select("business_unit_id")
    .eq("id", parsed.data.dealId)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!deal) return { error: "Deal not found." };

  const { error } = await supabase.from("negotiation_records").insert({
    organization_id: orgId,
    business_unit_id: deal.business_unit_id,
    deal_id: parsed.data.dealId,
    proposal_id: parsed.data.proposalId || null,
    topic: parsed.data.topic,
    prospect_objection: parsed.data.prospectObjection || null,
    original_amount: parsed.data.originalAmount ?? null,
    requested_price: parsed.data.requestedPrice ?? null,
    proposed_discount_percent: parsed.data.proposedDiscountPercent ?? null,
    revised_amount: parsed.data.revisedAmount ?? null,
    currency: parsed.data.currency,
    commercial_concern: parsed.data.commercialConcern || null,
    negotiation_notes: parsed.data.negotiationNotes || null,
    salesperson_response: parsed.data.salespersonResponse || null,
    outcome: parsed.data.outcome || null,
    next_action: parsed.data.nextAction || null,
    created_by: authorized.user.id,
  });

  if (error) return { error: error.message };
  revalidatePath("/deals");
  return { success: "Negotiation event recorded." };
}

export async function decideDiscountApprovalAction(
  approvalId: string,
  decision: "approved" | "rejected",
  comment?: string,
): Promise<DealActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  } catch {
    return { error: "Manager or owner permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: req } = await supabase
    .from("discount_approvals")
    .select("id, required_role")
    .eq("id", approvalId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!req) return { error: "Discount request not found." };
  if (req.required_role === "owner" && authorized.membership.role !== "owner") {
    return { error: "Owner approval is required for this discount level." };
  }

  const { error } = await supabase
    .from("discount_approvals")
    .update({
      status: decision,
      decided_by: authorized.user.id,
      decided_at: new Date().toISOString(),
      decision_comment: comment || null,
    })
    .eq("id", approvalId)
    .eq("organization_id", orgId);

  if (error) return { error: error.message };
  revalidatePath("/proposals");
  revalidatePath("/deals");
  return { success: `Discount request ${decision}.` };
}

export async function saveDiscountPolicyAction(
  _prev: DealActionState,
  formData: FormData,
): Promise<DealActionState> {
  const parsed = discountPolicySchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid discount policy." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin"]);
  } catch {
    return { error: "Admin or owner permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("discount_approval_policies").upsert(
    {
      organization_id: authorized.membership.organization_id,
      business_unit_id: context.activeUnit.id,
      sales_max_discount_percent: parsed.data.salesMaxDiscountPercent,
      manager_max_discount_percent: parsed.data.managerMaxDiscountPercent,
    },
    { onConflict: "organization_id,business_unit_id" },
  );

  if (error) return { error: error.message };
  revalidatePath("/proposals");
  return { success: "Discount approval thresholds saved." };
}
