import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { listPaymentGatewayStatuses } from "@/lib/finance/gateways";
import { FinanceWorkspace } from "@/features/finance/finance-workspace";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function FinancePage() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) redirect("/business-units");

  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;
  const supabase = await createSupabaseServerClient();

  const [clientsRes, invoicesRes, paymentsRes, refundsRes, subsRes] = await Promise.all([
    supabase
      .from("clients")
      .select("id, company_name, billing_gstin")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("company_name", { ascending: true }),
    supabase
      .from("invoices")
      .select(
        "id, invoice_number, client_id, status, currency, invoice_date, due_date, subtotal, cgst_total, sgst_total, igst_total, tax_total, total_amount, amount_paid, outstanding_balance",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("payments")
      .select(
        "id, invoice_id, client_id, amount, currency, payment_method, transaction_reference, status, paid_at",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("payment_refunds")
      .select("id, currency, amount, status")
      .eq("organization_id", orgId),
    supabase
      .from("subscriptions")
      .select(
        "id, name, client_id, billing_interval, amount, currency, next_billing_date, status, mandate_authorized",
      )
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("created_at", { ascending: false }),
  ]);

  return (
    <AppShell>
      <FinanceWorkspace
        businessUnitName={context.activeUnit.name}
        clients={clientsRes.data ?? []}
        invoices={invoicesRes.data ?? []}
        payments={paymentsRes.data ?? []}
        refunds={refundsRes.data ?? []}
        subscriptions={subsRes.data ?? []}
        gateways={listPaymentGatewayStatuses()}
        canApproveFinance={["owner", "admin", "manager"].includes(authorized.membership.role)}
        canRefund={["owner", "admin"].includes(authorized.membership.role)}
      />
    </AppShell>
  );
}
