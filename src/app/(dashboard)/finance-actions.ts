"use server";

import { revalidatePath } from "next/cache";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { fromMinorUnits, toMinorUnits } from "@/lib/deals/money";
import {
  createInvoiceSchema,
  createOnboardingTaskSchema,
  createSubscriptionSchema,
  recordPaymentSchema,
  refundSchema,
} from "@/lib/finance/schemas";
import { computeGstInvoiceTotals, computeReminderDate } from "@/lib/finance/tax-invoice";
import {
  DEFAULT_REMINDER_OFFSETS,
  getCurrentFinancialYear,
  getOnboardingChecklistForBusinessUnit,
} from "@/lib/finance/types";
import { createFollowUpNotification } from "@/lib/follow-ups/notifications-service";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type FinanceActionState = {
  error?: string;
  success?: string;
  id?: string;
};

const FINANCE_APPROVE_ROLES: Array<"owner" | "admin" | "manager"> = ["owner", "admin", "manager"];
const WRITE_ROLES: Array<"owner" | "admin" | "manager" | "sales"> = [
  "owner",
  "admin",
  "manager",
  "sales",
];

function formValues(fd: FormData) {
  return Object.fromEntries(fd.entries());
}

export async function convertDealToClientAction(dealId: string): Promise<FinanceActionState> {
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
    .select(
      "id, title, business_unit_id, prospect_id, primary_contact_id, accepted_proposal_id, assigned_to, status",
    )
    .eq("id", dealId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!deal) return { error: "Deal not found." };
  if (deal.status !== "won") {
    return { error: "Only Closed Won deals can be converted into active clients." };
  }

  // Prevent duplicate client creation
  const { data: existingClient } = await supabase
    .from("clients")
    .select("id")
    .eq("organization_id", orgId)
    .eq("prospect_id", deal.prospect_id)
    .maybeSingle();

  if (existingClient) {
    return { success: "Client record already exists for this prospect.", id: existingClient.id };
  }

  const [prospectRes, buRes] = await Promise.all([
    supabase
      .from("prospects")
      .select("business_name, email, phone, location")
      .eq("id", deal.prospect_id)
      .maybeSingle(),
    supabase
      .from("business_units")
      .select("name")
      .eq("id", deal.business_unit_id)
      .maybeSingle(),
  ]);

  const { data: client, error } = await supabase
    .from("clients")
    .insert({
      organization_id: orgId,
      business_unit_id: deal.business_unit_id,
      prospect_id: deal.prospect_id,
      primary_contact_id: deal.primary_contact_id,
      deal_id: deal.id,
      accepted_proposal_id: deal.accepted_proposal_id,
      account_manager_id: deal.assigned_to ?? authorized.user.id,
      company_name: prospectRes.data?.business_name ?? deal.title,
      billing_email: prospectRes.data?.email ?? null,
      billing_phone: prospectRes.data?.phone ?? null,
      billing_address: prospectRes.data?.location ?? null,
      onboarding_status: "in_progress",
      status: "active",
    })
    .select("id")
    .single();

  if (error || !client) return { error: error?.message ?? "Failed to convert client." };

  // Seed BU-specific onboarding project & checklist tasks
  const { data: project } = await supabase
    .from("onboarding_projects")
    .insert({
      organization_id: orgId,
      business_unit_id: deal.business_unit_id,
      client_id: client.id,
      deal_id: deal.id,
      name: `Onboarding: ${prospectRes.data?.business_name ?? deal.title}`,
      current_stage: "client_converted",
      owner_id: deal.assigned_to ?? authorized.user.id,
    })
    .select("id")
    .single();

  if (project) {
    const checklist = getOnboardingChecklistForBusinessUnit(buRes.data?.name ?? "");
    await supabase.from("onboarding_tasks").insert(
      checklist.map((title, idx) => ({
        organization_id: orgId,
        business_unit_id: deal.business_unit_id,
        project_id: project.id,
        title,
        priority: idx < 2 ? "high" : "medium",
        status: "todo",
        sort_order: idx,
      })),
    );
  }

  await createFollowUpNotification(supabase, {
    organizationId: orgId,
    businessUnitId: deal.business_unit_id,
    recipientUserId: deal.assigned_to ?? authorized.user.id,
    prospectId: deal.prospect_id,
    notificationType: "client_converted",
    title: `Client converted: ${prospectRes.data?.business_name ?? deal.title}`,
    body: "Onboarding project and business-unit checklist created.",
    dedupeKey: `client_conv:${client.id}`,
  });

  revalidatePath("/clients");
  revalidatePath("/deals");
  revalidatePath("/onboarding-projects");
  return { success: "Client record and onboarding checklist created.", id: client.id };
}

export async function createInvoiceAction(rawPayload: unknown): Promise<FinanceActionState> {
  const parsed = createInvoiceSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid invoice input." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: client } = await supabase
    .from("clients")
    .select("id, business_unit_id")
    .eq("id", parsed.data.clientId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!client) return { error: "Client not found." };

  const fy = getCurrentFinancialYear(new Date(parsed.data.invoiceDate));
  const { data: seqNumber, error: seqErr } = await supabase.rpc("next_invoice_number", {
    p_org_id: orgId,
    p_financial_year: fy,
    p_prefix: "ECAS",
  });

  if (seqErr || !seqNumber) {
    return { error: seqErr?.message ?? "Could not allocate unique invoice number." };
  }

  const totals = computeGstInvoiceTotals({
    items: parsed.data.items,
    taxMode: parsed.data.taxMode,
    isInterState: parsed.data.isInterState,
  });

  const { data: invoice, error: invErr } = await supabase
    .from("invoices")
    .insert({
      organization_id: orgId,
      business_unit_id: client.business_unit_id,
      client_id: client.id,
      deal_id: parsed.data.dealId || null,
      proposal_id: parsed.data.proposalId || null,
      invoice_number: String(seqNumber),
      financial_year: fy,
      status: "draft",
      currency: parsed.data.currency,
      invoice_date: parsed.data.invoiceDate,
      due_date: parsed.data.dueDate,
      billing_legal_name: parsed.data.billingLegalName || null,
      billing_gstin: parsed.data.billingGstin || null,
      billing_address: parsed.data.billingAddress || null,
      place_of_supply: parsed.data.placeOfSupply || null,
      supplier_gstin: parsed.data.supplierGstin || null,
      is_inter_state: parsed.data.isInterState,
      tax_mode: parsed.data.taxMode,
      subtotal: Number(totals.subtotal),
      discount_total: Number(totals.discountTotal),
      cgst_total: Number(totals.cgstTotal),
      sgst_total: Number(totals.sgstTotal),
      igst_total: Number(totals.igstTotal),
      tax_total: Number(totals.taxTotal),
      total_amount: Number(totals.totalAmount),
      amount_paid: 0,
      outstanding_balance: Number(totals.totalAmount),
      payment_terms: parsed.data.paymentTerms || null,
      notes_public: parsed.data.notesPublic || null,
      internal_notes: parsed.data.internalNotes || null,
      created_by: authorized.user.id,
    })
    .select("id")
    .single();

  if (invErr || !invoice) return { error: invErr?.message ?? "Failed to create invoice." };

  await supabase.from("invoice_items").insert(
    parsed.data.items.map((item, idx) => ({
      organization_id: orgId,
      invoice_id: invoice.id,
      service_id: item.serviceId || null,
      sort_order: idx,
      title: item.title,
      description: item.description || null,
      hsn_sac: item.hsnSac || null,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      discount_percent: item.discountPercent,
      tax_rate_percent: item.taxRatePercent,
      line_total: Number(totals.lineTotals[idx] ?? 0),
    })),
  );

  revalidatePath("/finance");
  return { success: `Draft invoice ${seqNumber} created.`, id: invoice.id };
}

export async function issueInvoiceAction(invoiceId: string): Promise<FinanceActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(FINANCE_APPROVE_ROLES);
  } catch {
    return { error: "Manager, admin, or owner permission required to issue invoices." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: inv } = await supabase
    .from("invoices")
    .select("id, invoice_number, business_unit_id, due_date, status")
    .eq("id", invoiceId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!inv) return { error: "Invoice not found." };
  if (inv.status !== "draft" && inv.status !== "approved") {
    return { error: `Cannot issue invoice from status "${inv.status}".` };
  }

  const { error } = await supabase
    .from("invoices")
    .update({
      status: "issued",
      issued_at: new Date().toISOString(),
      approved_by: authorized.user.id,
    })
    .eq("id", inv.id)
    .eq("organization_id", orgId);

  if (error) return { error: error.message };

  // Queue deduplicated payment reminders
  const reminderRows = DEFAULT_REMINDER_OFFSETS.map((offset) => ({
    organization_id: orgId,
    business_unit_id: inv.business_unit_id,
    invoice_id: inv.id,
    offset_days: offset,
    scheduled_for: computeReminderDate(inv.due_date, offset),
    channel: "internal",
    status: "pending",
    dedupe_key: `inv_rem:${inv.id}:${offset}`,
  }));
  await supabase.from("payment_reminders").insert(reminderRows);

  await createFollowUpNotification(supabase, {
    organizationId: orgId,
    businessUnitId: inv.business_unit_id,
    notificationType: "invoice_issued",
    title: `Invoice issued: ${inv.invoice_number}`,
    body: `Due on ${inv.due_date}. Reminders queued.`,
    dedupeKey: `inv_issued:${inv.id}`,
  });

  revalidatePath("/finance");
  return { success: `Invoice ${inv.invoice_number} issued and locked.` };
}

export async function recordManualPaymentAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const parsed = recordPaymentSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid payment entry." };
  }

  let authorized;
  try {
    authorized = await requireOrganizationRole(FINANCE_APPROVE_ROLES);
  } catch {
    return { error: "Manager, admin, or owner permission required to record payments." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: inv } = await supabase
    .from("invoices")
    .select("id, invoice_number, business_unit_id, client_id, deal_id, currency, total_amount, amount_paid, status")
    .eq("id", parsed.data.invoiceId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!inv) return { error: "Invoice not found." };
  if (["cancelled", "void", "draft"].includes(inv.status)) {
    return { error: `Payments cannot be recorded against a ${inv.status} invoice.` };
  }

  const totalMinor = toMinorUnits(inv.total_amount);
  const alreadyPaidMinor = toMinorUnits(inv.amount_paid);
  const payMinor = toMinorUnits(parsed.data.amount);
  const newPaidMinor = alreadyPaidMinor + payMinor;
  if (newPaidMinor > totalMinor) {
    return { error: "Payment amount exceeds outstanding invoice balance." };
  }

  const newBalanceMinor = totalMinor - newPaidMinor;
  const newStatus = newBalanceMinor === 0 ? "paid" : "partially_paid";

  const { data: payment, error: payErr } = await supabase
    .from("payments")
    .insert({
      organization_id: orgId,
      business_unit_id: inv.business_unit_id,
      client_id: inv.client_id,
      invoice_id: inv.id,
      deal_id: inv.deal_id,
      amount: parsed.data.amount,
      currency: inv.currency,
      payment_method: parsed.data.paymentMethod,
      provider: "manual",
      transaction_reference: parsed.data.transactionReference || null,
      status: "successful",
      reconciliation_status: "matched",
      idempotency_key: parsed.data.idempotencyKey || `manual:${inv.id}:${Date.now()}`,
      paid_at: new Date().toISOString(),
      recorded_by: authorized.user.id,
      notes: parsed.data.notes || null,
    })
    .select("id")
    .single();

  if (payErr || !payment) return { error: payErr?.message ?? "Failed to record payment." };

  await supabase.from("payment_events").insert({
    organization_id: orgId,
    payment_id: payment.id,
    invoice_id: inv.id,
    provider: "manual",
    event_type: "payment_recorded_successful",
    payload: { amount: parsed.data.amount, reference: parsed.data.transactionReference || null },
  });

  await supabase
    .from("invoices")
    .update({
      amount_paid: Number(fromMinorUnits(newPaidMinor)),
      outstanding_balance: Number(fromMinorUnits(newBalanceMinor)),
      status: newStatus,
    })
    .eq("id", inv.id)
    .eq("organization_id", orgId);

  // Stop pending reminders once fully paid
  if (newStatus === "paid") {
    await supabase
      .from("payment_reminders")
      .update({ status: "stopped" })
      .eq("invoice_id", inv.id)
      .eq("organization_id", orgId)
      .eq("status", "pending");
  }

  await createFollowUpNotification(supabase, {
    organizationId: orgId,
    businessUnitId: inv.business_unit_id,
    notificationType: "payment_received",
    title: `Payment received (${inv.currency} ${parsed.data.amount}) for ${inv.invoice_number}`,
    body: `Invoice status: ${newStatus.replaceAll("_", " ")}.`,
    dedupeKey: `pay_rx:${payment.id}`,
  });

  revalidatePath("/finance");
  return { success: `Payment recorded. Invoice is now ${newStatus.replaceAll("_", " ")}.` };
}

export async function recordRefundAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const parsed = refundSchema.safeParse(formValues(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid refund." };

  let authorized;
  try {
    authorized = await requireOrganizationRole(["owner", "admin"]);
  } catch {
    return { error: "Owner or admin permission required for refunds." };
  }

  const orgId = authorized.membership.organization_id;
  const supabase = await createSupabaseServerClient();

  const { data: payment } = await supabase
    .from("payments")
    .select("id, invoice_id, amount, currency, status")
    .eq("id", parsed.data.paymentId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (!payment) return { error: "Payment not found." };
  if (toMinorUnits(parsed.data.amount) > toMinorUnits(payment.amount)) {
    return { error: "Refund amount cannot exceed original payment." };
  }

  const { error } = await supabase.from("payment_refunds").insert({
    organization_id: orgId,
    payment_id: payment.id,
    invoice_id: payment.invoice_id,
    amount: parsed.data.amount,
    currency: payment.currency,
    reason: parsed.data.reason,
    status: "processed",
    approved_by: authorized.user.id,
  });

  if (error) return { error: error.message };

  const fullRefund = toMinorUnits(parsed.data.amount) === toMinorUnits(payment.amount);
  await supabase
    .from("payments")
    .update({ status: fullRefund ? "refunded" : "partially_refunded" })
    .eq("id", payment.id)
    .eq("organization_id", orgId);

  await supabase.from("payment_events").insert({
    organization_id: orgId,
    payment_id: payment.id,
    invoice_id: payment.invoice_id,
    provider: "manual",
    event_type: fullRefund ? "payment_refunded" : "payment_partially_refunded",
    payload: { amount: parsed.data.amount, reason: parsed.data.reason },
  });

  revalidatePath("/finance");
  return { success: "Refund recorded in immutable ledger." };
}

export async function createSubscriptionAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const parsed = createSubscriptionSchema.safeParse({
    ...formValues(formData),
    mandateAuthorized: formData.get("mandateAuthorized") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid subscription." };

  let authorized;
  try {
    authorized = await requireOrganizationRole(FINANCE_APPROVE_ROLES);
  } catch {
    return { error: "Manager, admin, or owner permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("subscriptions").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    client_id: parsed.data.clientId,
    service_id: parsed.data.serviceId || null,
    name: parsed.data.name,
    billing_interval: parsed.data.billingInterval,
    amount: parsed.data.amount,
    currency: parsed.data.currency,
    start_date: parsed.data.startDate,
    next_billing_date: parsed.data.startDate,
    status: "active",
    mandate_authorized: parsed.data.mandateAuthorized,
  });

  if (error) return { error: error.message };
  revalidatePath("/finance");
  return { success: "Recurring subscription created." };
}

export async function updateOnboardingStageAction(
  projectId: string,
  stage: string,
): Promise<FinanceActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("onboarding_projects")
    .update({ current_stage: stage })
    .eq("id", projectId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: error.message };
  revalidatePath("/onboarding-projects");
  return { success: `Onboarding stage updated to ${stage.replaceAll("_", " ")}.` };
}

export async function toggleOnboardingTaskAction(
  taskId: string,
  nextStatus: "todo" | "in_progress" | "blocked" | "completed",
): Promise<FinanceActionState> {
  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("onboarding_tasks")
    .update({
      status: nextStatus,
      completed_at: nextStatus === "completed" ? new Date().toISOString() : null,
    })
    .eq("id", taskId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: error.message };
  revalidatePath("/onboarding-projects");
  return { success: "Task updated." };
}

export async function addOnboardingTaskAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const parsed = createOnboardingTaskSchema.safeParse(formValues(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid task." };

  let authorized;
  try {
    authorized = await requireOrganizationRole(WRITE_ROLES);
  } catch {
    return { error: "Permission required." };
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Active business unit required." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("onboarding_tasks").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    project_id: parsed.data.projectId,
    title: parsed.data.title,
    description: parsed.data.description || null,
    priority: parsed.data.priority,
    due_date: parsed.data.dueDate || null,
    status: "todo",
  });

  if (error) return { error: error.message };
  revalidatePath("/onboarding-projects");
  return { success: "Onboarding task added." };
}
